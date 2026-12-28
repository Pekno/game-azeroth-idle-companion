# The game's two languages

Part of the world and the client's pictures docs (docs/content.md).
Built for issue #23 (the owner, 2026-12-28): the game speaks French and English, and Classic's names follow the language.

## The rule

- **French is the source.** The code writes its text in French inside `tr` (`src/i18n/index.ts`): tr`` `Tu reçois ${n}.` `` or `tr('Fermer')`, and ``msg`…` `` where a chat line keeps item references.
  In French nothing is looked up. In English the French template (`Tu reçois {0}.`) is the key into `src/i18n/en.json`.
- **Every text a player reads goes through `tr`**, and its English into `en.json` in the same change. `npm run i18n` lists what is missing, what nothing writes any more and the placeholders that don't match; `tests/unit/i18n.test.ts` fails on any of them.
- **Never compare a shown text** (`label === 'Choisi'`): it is another one in English. Compare the id, or `tr('Choisi')`.
- **The French ids stay ids**: a class (`'Guerrier'`), a stat (`'Endurance'`), a posture's value is stored and compared in French, and shown with `tr(id)`. `WORDS` in `tools/i18n/scan.ts` names those words, which no `tr('…')` in the code spells.
- **Numbers and marks**: `decimal()`, `percent()` (` %`, `%`), `nth(n)` (`2e`, `2nd`), `pl(n)` (the plural's s), `low(s)` (a name in the middle of a sentence: French writes a class small), `locale()` for the browser's formats.
  A template with no word in it (`{0} : {1}`) needs no entry: `tr` drops French's space before the mark by itself.
- **What stays French in both**: the release notes (`src/ui/changelog.ts`), the rival guilds' names (the save keeps them by name) and the workshop is in English in both.

## The language in play

- `src/entry.ts` is the page's first module: it reads the choice (`src/save/lang.ts`, the `localStorage` key `azeroth-idle-lang`; without one, French), sets the language, and only then loads `main.ts`: a constant built as a module loads is translated too.
  So a change of language is a reload (`src/ui/language.ts`), and a game in play saves itself on the way out.
- The button is on the login, the character select, the creation screen and in the Game Menu, and reads the other language's own name.
- `src/i18n/files.ts` gives the files of the language: Classic's names, and the base's texts (`src/content/names/base.en.json` holds the English of `base.json`'s barks, races and classes at the same places, laid over it by `overlay`).

## Classic's names

- **`world.json` stays in Classic's English**, as the dump writes it. In French `localizeWorld` (`src/content/names.ts`) lays `src/content/names/fr.json` over it before `buildContent`: about 2.3 MB (GPL v3), fetched at boot, never in the English game.
  `visitNames` is the one walk over everything the world names: the tool collects the names with it, the game replaces them. A new named thing in the world goes there (a unit test fails on a name it does not reach).
- **A name the code tells things apart by keeps its English beside it** (`en`: items, creatures, spells, talents, racials, recipes, docks…): read it with `enOf(d)`. A rule or a save that compared `d.name` would depend on the language; `enOf` does not. A spell's `line` is always English.
- **A save follows the player from one language to the other.** The items are saved by id and named again at load (a rolled item also by its `suffix`); a trip's route keeps the language its places are named in, and is planned again in another one (`docs/save/outing-and-quests.md`).
  Known limit: a disenchant order waiting in the artisans' queue under an item's old name may be dropped by a change of language.

## Where the French names come from

`npm run names -- fetch` puts the sources in the gitignored `local/locales/`, `npm run names -- build` writes `src/content/names/fr.json` from them and `world.json` (`tools/names/`):

1. `tools/names/hand.json`: the few names no source has (the instances’ wings, Alterac Valley’s towers and graveyards, some objectives’ words). It wins over the others.
2. **The client's tables, frFR**, from Blizzard's CDN through wow.export's remote mode, by id: items, spells, talents' tabs, factions, sets, flight masters, instances, bosses.
   Classic Era's come first; **for places, retail's** come first, for the later names (« Hurlevent », « Forgefer »): the owner's choice, and what the quests' French texts say.
3. **AzerothCore's** `*_locale` tables, then **MangosZero's** French pack, for what the server sends and no table holds: the creatures and the quests (title, details, objectives, the giver's words at the end).

What none of them names stays English and is listed in `local/import/names-fr.txt` with each kind's count.
At the first build (2026-12-28): every item, quest title, objective, place and faction; 4,791 of 5,110 creatures; 1,402 of 1,675 texts of a quest's end.
Most creatures left are proper names, the same in French. AzerothCore's « French » rows that are really the English text (about 170 of a quest's end) are refused, and a later patch's marks (« [DEPRECATED 4.x] ») are taken off the names.

**After an import** (`npm run import:cmangos -- build`), run `npm run names -- build`, then `npm run i18n` (the importer writes some tooltip lines in French, and they are keys too).

## Adding a language

`LANGS` in `src/i18n/index.ts`, its table beside `en.json`, its names file from the same tool with another locale, its file in `fetchNames`, and a button that offers more than one other language.
