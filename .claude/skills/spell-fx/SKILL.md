---
name: spell-fx
description: How to recreate a spell's visual effect in Azeroth Idle Companion from the game client's own spell models - reading the client reference (npm run fx:reference), comparing with what the workshop plays today, authoring the effect in ../pixelfx, wiring it into the fight director by a family or school rule, testing, and having the owner look at it in the workshop. Use whenever a class's skills (or a monster's spells) should look like the real ones, one spell or a whole class. Not for a creature's or a hero's sheet (`bake`), nor for an icon or a UI picture (`client-asset`).
---

# A spell's effect, from the client

The game draws every spell with pixelfx effects (`src/render/fx-director.ts`, the library vendored in `src/render/pixelfx/`). The goal is an effect **nearly identical to the client's, or at least with the same vibe** (the owner, 2026-11-24), read from the client's own spell models rather than from memory or a wiki: the wikis don't describe visuals, and Wowhead's pages sit behind a bot check (never solve it).
Cone of Cold (a quick frost tornado from the hand) and Frostbolt (a spinning ice shard and its frost hit) were made this way: `docs/ui/fx-and-scenes.md` and `docs/design/decisions/pictures-and-effects.md` hold what was decided.

Work in a worktree off a `feat/<topic>` branch as usual (CLAUDE.md « Starting work »); pixelfx work goes on the local `azeroth` branch of `../pixelfx` (never pushed). One spell at a time, the owner looking at each before the next.

## 1. The client reference

```
npm run fx:reference -- mage                      # a whole class (English name, or the game's French key)
npm run fx:reference -- mage --only "Frostbolt"   # some lines
npm run fx:reference -- pet npc:416               # a pet's spells (the Imp)
```

It reads the client tables in `local/client/*.csv` (SpellXSpellVisual → SpellVisual → events → kits → models), exports the models it lacks from the client through the bake's own wow.export (`tools/bake-models/wowexport.ts`, about a second a model; never the owner's own wow.export), reads their particles, ribbons and bones (`tools/fx-reference/m2.ts`), and writes `local/client/spells/_ref/<class>/reference.md` and `index.html` (each texture beside its colour and alpha ramps: open it in a browser). Each model's folder holds its glTF, `batches.json` (how each mesh blends), the raw `.m2`, `particles.json` and `textures/`.

How to read a spell's entry:
- **The cues:** when (precast, cast, missile, impact, aura, channel, area), on whom, which model at which attach point (hands, chest, base, head), the caster's animation, a body tint (`procedural type 1`: the chill's blue, Ice Block's lavender). The missile speed (yd/s) is the spell's own (the world has it too: `SpellDef.speed`).
- **Each emitter:** its texture (a flipbook `8×8` is animated smoke or mist), blend (additive glows), rate, life, speed, spread, colour → alpha → size over a particle's life, when it is on in the model's sequence. Sizes are given in yards and at 12 px a yard; many come out under a pixel: what reads at game size are the few big things (clouds, flashes, fast sparks). Match those first.
- **The bones:** « turns N° in M ms » on an emitter's bone **or on a parent bone** spins it round. Cone of Cold's snow spins on its parent bones (a tornado); Frostbolt's shard spins on bone 3 (`moving bones`). Missing this made the first Cone of Cold a flat fan.
- **Ribbons** are trails left behind a moving bone (Frostbolt's two blue streaks).
- A mesh model (no particles) is drawn by its glTF and textures: look at the textures in `textures/` (the Read tool shows a PNG).
- Several ranks share one visual; the last rank is listed only when it differs.
- Write down, in a line, what it is: « a quick frost tornado from the hand », « a spinning ice shard trailing mist and snow, bursting in a cyan star ». Say it to the owner if the look is open.

## 2. What the game plays today

The workshop: `npm run dev`, then `/workshop.html#characters/<race>.<Class>.<g>/fx/<Spell line>`, « Spell effects ». Its reference line names the pixelfx files the director started and when (`classic/cast-hand @400, classic/cone @600`). The target distance slider (kept as `?dist=`) moves the monster; 0.1× and « Step » slow it down.
Screens from a script (Chrome's own screenshots time out on this machine): `npm run fx:reference -- shoot mage "Frostbolt" --dist 196 --at 1900,2000,2100 --port <dev port>`, then Read the PNGs.

Where the choice is made: `src/render/spell-fx.ts` (`spellFx`: the family, the school, the flags, from the spell's own data) and `src/render/fx-director.ts` (which effect each family × school spawns, with which options).

## 3. Author it in pixelfx

Load the `pixelfx` skill: its method (render, look, fix the worst thing, three rounds at least, `node tools/check.mjs`) and its contract (`docs/AUTHORING.md`). In `../pixelfx` on `azeroth`:
- `src/fx/classic/<name>.js`, using `_lib.js` (the schools' ramps, `tdot`, `puff`); its header says what client model it was read from, and what it changes on purpose (Cone of Cold spins faster than the client so it reads).
- The client's colours as its default ramp when they differ from the school's (`CONE_FROST`), the school's ramp for other schools.
- The game's scale: a body is about 28 px, the hand at (9, −12) from the feet. The screen squeezes distances between bodies: the party-to-pack gap is 52 px.
- A missile is a loop, head at the origin, flying right, its tail drawn behind (the director moves it and cuts the tail at the hand); an impact a one-shot on the chest; a cone or a spray from the hand, facing right (the director flips it).
- Render, read `records/classic/<name>/contact.png`, judge against the reference, fix, again. Check `--opts` with another school's palette when it is a school's effect. Then `node tools/check.mjs classic/<name>` clean, `node tools/index.mjs`, commit on `azeroth`.

## 4. Wire it into the game

- `tools/sync-pixelfx.ts`: the file in `EFFECTS`; `src/render/pixelfx/types.d.ts`: its module declared (alphabetical among `classic/`); `npm run fx:sync` (it rewrites the vendored files: many show as changed by their line endings only, they drop out once staged).
- The director: **a rule from the data before an exception by name**. A family × school (every frost bolt flies `frostbolt`), a flag `spellFx` reads off the spell (`cone`: the damage's area is a frontal cone of a magic school), and only last a line in `FX_BY_LINE`. Say who else the rule catches (monsters' spells, other ranks) and check the list: Cone of Cold's rule caught 48 monster breaths, the physical ones left out on purpose.
- What the game rules already say wins over the picture: a cone runs its own length (`CONE_REACH`), it doesn't stretch to a target the sim wouldn't reach; a missile with a speed flies its distance (`render/combat.ts` `flightMsOf`).
- Tests: `tests/unit/fx-director.test.ts`: the effect in `EFFECT_LIST` (one-shots) or `LOOP_LIST` (missiles), in `WIDE` when it runs far (it must stay in the 384×216 scene from every anchor: a long tail leaks at the leftmost one, x 60); the family's case in `CASES` naming what it now starts; `tests/unit/spell-fx.test.ts` for a new flag (a class line and a monster spell that get it, one that doesn't).
- `npm run check`, `npx vitest run tests/unit/fx-director.test.ts tests/unit/spell-fx.test.ts`, then `shoot` it at the moments that matter and look.

## 5. The owner looks at it

Start a dev server on the worktree (`npx vite --port <free port> --strictPort` from it, in the background) and give him the workshop link with `?dist=` when distance matters. He judges the motion, not your contact sheet: the first Cone of Cold had the client's colours and particles and still wasn't it (« more like a sort of really quick tornado coming out »). Expect a round or two.
Then: the topic's docs (`docs/ui/fx-and-scenes.md`: what each family × school draws and from which client model), the decision under `## Decided` of `docs/design/decisions/pictures-and-effects.md` when he decided something, the fragment (a French line the player reads, the notes in English), commit, `npm run integrate`.

## Gotchas

- **A script's edit silently does nothing** → the repo's files have CRLF line endings and the `replace` was on `\n` text. Edit with the Edit tool, or split on the file's own line ending.
- **The effect has the client's colours and particles and still isn't it** → a spinning bone was missed, on the emitter or on a parent (the first Cone of Cold was a flat fan). Read « turns N° in M ms » before authoring.
- **A floor is drawn through a hand effect** → `bg: "ground"` draws it through the origin. A hand effect uses `bg: "dark"`.
- **A small shape disappears in its own light** → an additive glow drowns it. A dark rim first, a softer glow (Frostbolt's shard).
- **`check.mjs` warns that a one-shot does not end empty** → lengthen `duration` rather than cut the fade.
- **`fx-director.test.ts` fails on the scene's bounds** → a long trail or snow leaks out from the leftmost anchor (x 60). Shorten its life, and list the effect in `WIDE` when it runs far.
- **Dozens of files show as changed after `fx:sync`** → line endings only; they drop out once staged.
- **A rule caught spells it should not** → a family × school or a flag reaches monsters' spells and other ranks. List who it catches before wiring it (Cone of Cold's caught 48 monster breaths).
- **The picture asks for a longer reach or another timing** → that is the sim's rule. Ask before changing what a spell does: the effect follows the game, it doesn't make it.
- **Chrome's own screenshots time out** → use `npm run fx:reference -- shoot …`, then Read the PNGs.

## Check

1. In `../pixelfx`: `node tools/check.mjs classic/<name>` is clean and `node tools/index.mjs` was run; the work is committed on `azeroth`.
2. `npm run check`, then `npx vitest run tests/unit/fx-director.test.ts tests/unit/spell-fx.test.ts` (PowerShell, upper-case `C:\…`) pass, with the effect in its list and its family's case naming what it starts.
3. `shoot` at the moments that matter, the PNGs opened with the Read tool: the effect starts at the hand, flies its distance, ends empty, stays in the scene.
4. Motion is not yours to judge from stills: give the owner the workshop link (with `?dist=` when distance matters), ask him to play it and report whether it reads as the client's spell.

## The pixelfx checkout

- The game's effects are committed on the local branch `azeroth` of `../pixelfx` (never pushed: `origin` is the library's public upstream). The checkout stays on it, so `npm run fx:sync` reads it.
- Uncommitted files there: `diff -rq ../pixelfx/src/fx src/render/pixelfx/fx` first. Identical to the vendored copy means the game's own work, not another session's.
- `node tools/index.mjs` regenerates the registry, the catalog and the README's count after an effect is added or deleted.
- Refactoring an effect (helpers exported for a sibling): hash `renderFrames(...).frames[].clear` for every `kind` and a tall `h`, against a scratch worktree of the base. Contact sheets of the default kind miss the others.
- `node tools/check.mjs <category>` takes minutes on a big category: run it in the background.
