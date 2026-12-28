# Licences

Azeroth Idle Companion is a fan project. It is not affiliated with, endorsed by or connected to Blizzard Entertainment; World of Warcraft and its names are Blizzard's.

| What | Licence | Whose |
|---|---|---|
| Everything not listed below: the game's code, its tools, its tests, its docs | MIT (`LICENSE`): reuse it freely, keep the copyright notice | Pekno |
| `src/content/world.json` | GPL v3 (`LICENSE-GPL-3.0.txt`) | derived from the [CMaNGOS classic-db](https://github.com/cmangos/classic-db) world database |
| `src/content/names/fr.json` | GPL v3 (`LICENSE-GPL-3.0.txt`) | the French names laid over that world: creatures and quests from [AzerothCore](https://github.com/azerothcore/azerothcore-wotlk) and [MangosZero](https://github.com/mangoszero/database) (both GPL v2 or later), the rest from the game client's own tables, Blizzard Entertainment's |
| `tools/import-cmangos/bosses/` | GPL v3 (`LICENSE-GPL-3.0.txt`) | what each boss casts and when, transcribed from the boss scripts of [CMaNGOS mangos-classic](https://github.com/cmangos/mangos-classic) |
| `tests/fixtures/cmangos-mini.sql` | MIT | an invented mini dump in CMaNGOS's table layout, with none of its data |
| `src/render/pixelfx/` | MIT (`src/render/pixelfx/LICENSE`) | the pixelfx library, vendored |
| The game client's pictures, fonts and models | not in this repository | Blizzard Entertainment |

The world file, the French names and the boss lists are data the game loads; a copy of this repository, or a build of the game, that carries them carries the GPL v3's terms for them.

The pictures the game draws are made from a copy of the game client by the tools here and kept outside the repository (`docs/commands/assets.md`). Nothing here grants any right to them.
