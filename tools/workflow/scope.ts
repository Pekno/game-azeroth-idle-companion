/*
 * What a change has to be replayed against: which e2e specs and which balance blocks `npm run integrate` runs for it.
 *
 * Three levels of checking (docs/commands/workflow.md):
 *   - while working: check + the related unit tests;
 *   - integrate: check, ALL the unit tests, then only the e2e specs and the light balance blocks the changed paths touch (this table);
 *   - release --finish (a cut: the version made from what landed): the full e2e, once.
 *
 * Pure (no Node API): tests/unit/workflow-scope.test.ts checks the table against the real blocks and specs. A spec that
 * does not exist on disk (yet) is skipped with a warning by integrate; the test is where a wrong name shows up.
 */

/**
 * The balance blocks `scopeOf` never runs by itself: the full report is ≈ 32 min on 15 cores and these are what makes it
 * so. Compute per block in a full run (seconds, summed over its units, not wall): set 741, rep 14 (light), raid 4405,
 * offline 4472, professions 8204, reputation 3156, pvp 3328. Every other block is ≤ ~160 s of compute
 * (traits 156, guild 134, dungeons-high 51, gear 50, rares 43, dungeons 41, bags 32 …): seconds of wall each.
 * A rule may name one: it lands in `heavySkipped`, and `--blocks pvp` (or the release) runs it.
 *
 * The climb is not one since v148 (issue #178, the owner: « If it takes 6 minutes I think we can have Climb in every sim
 * integrate »): v148's `npm run balance:main` ran it in 374 s of wall with 15 workers (5,043 s of compute over its 492
 * units; its slowest seed, one 1→60 climb, 306 s, sets the wall). Every sim rule that can move XP, gold, loot, fights or
 * zone play names it, and integrate compares it with the base's own run (local/workflow/main-vNN-climb.json).
 */
export const HEAVY_BLOCKS: readonly string[] = ['set', 'plateau', 'raid', 'offline', 'professions', 'reputation', 'pvp', 'bg-full'];

/** The blocks run when a sim file matches no rule: does the sim still produce sane zone, fight and dungeon numbers. */
export const DEFAULT_SIM_BLOCKS: readonly string[] = ['zone', 'combat', 'dungeons'];

export interface ScopeRule {
  /** Repo-relative paths: exact, a prefix (ends with `/`), or a glob (`*` within a folder, `**` across folders). */
  paths: readonly string[];
  /** Spec basenames (`guild` for tests/e2e/guild.spec.ts), or `'all'` for the full e2e. Omitted: none. */
  e2e?: readonly string[] | 'all';
  /** Balance block ids (`node tools/balance.ts --list`). Heavy ones are reported, not run. Omitted: none. */
  blocks?: readonly string[];
  why: string;
}

/* The groups of specs that look at the same screen. */
/** The six stories cut from the full playthrough (tests/e2e/story-*.spec.ts). */
const STORIES = ['story-creation', 'story-zone', 'story-town', 'story-windows', 'story-dungeon', 'story-guild'];

/** The story a playthrough step module belongs to (tests/e2e/playthrough/steps/NN-*.ts). */
const STORY_OF_STEP = (n: number): string =>
  n === 1 || n >= 17 ? 'story-creation' : n <= 6 ? 'story-zone' : n <= 9 ? 'story-town' : n <= 12 ? 'story-windows' : n <= 14 ? 'story-dungeon' : 'story-guild';

const BAR = ['bar', 'bar-state', 'stancebar'];
const FRAMES = ['party-frames', 'power-bar', 'hidden-units', 'polymorph', 'bar-state', 'story-zone', 'story-dungeon'];
const SELECT = ['story-creation', 'wide', 'save-migration', 'logout'];
const TRADES = ['trade-window', 'alchemy', 'enchanting', 'emissaries', 'guild-orders'];

/** The paths that change nothing the game does. */
export const NOTHING_PATHS: readonly string[] = ['docs/**', '**/*.md', 'release/next/**', 'balance/refs/**', '.github/**', '.gitignore', '.gitattributes'];

/** The unit tests that guard those files: all that integrate runs when every changed path is one of them. */
export const DOCS_UNIT_TESTS: readonly string[] = [
  'tests/unit/release-fragments.test.ts',
  'tests/unit/changelog.test.ts',
  'tests/unit/workflow.test.ts',
  'tests/unit/workflow-scope.test.ts',
];

export const SCOPE: readonly ScopeRule[] = [
  /* ---------- nothing to replay ---------- */
  { paths: NOTHING_PATHS, why: 'docs, notes, fragments, pinned refs and CI config change nothing the game does' },
  { paths: ['tools/**', 'tests/unit/**'], why: 'tooling and unit tests: check and the unit tests are the whole gate (tools/balance* and the e2e below add to it)' },
  { paths: ['tools/balance.ts', 'tools/balance/**'], blocks: ['zone'], why: 'the report itself: does it still run (one light block)' },
  { paths: ['tools/dungeon-routes/simulate.ts'], blocks: ['routes'], why: 'the route simulation, which the routes block plays (≈ 40 s of wall)' },
  { paths: ['src/ui/changelog.ts', 'src/ui/talent-text/**'], why: 'release text, and no screen of a build changes' },

  /* ---------- everything on screen ---------- */
  {
    paths: [
      'tests/e2e/playthrough/fixture.ts',
      'tests/e2e/**',
      'playwright.config.ts',
      'vite.config.ts',
      'index.html',
      'package.json',
      'package-lock.json',
      'src/main.ts',
      'src/entry.ts',
      'src/i18n/**',
      'src/content/names/**',
      'src/ui/app.ts',
      'src/ui/screen.ts',
      'src/ui/layout.ts',
      'src/ui/life.ts',
      'src/ui/boot.ts',
      'src/ui/hud.ts',
      'src/ui/kit.ts',
      'src/ui/menubar.ts',
      'src/ui/cast-end.ts',
      'src/ui/types.ts',
      'src/ui/windows.ts',
      'src/ui/frame.ts',
      'src/render/stage.ts',
      'src/assets/**',
      'assets.lock.json',
      'src/content/world.json',
    ],
    e2e: 'all',
    why: 'the shared fixture and config, the boot, the screen, the HUD, the window manager, the client art and the world are on screen in every spec',
  },
  { paths: ['src/content/world.json'], blocks: ['zone', 'zones', 'dungeons', 'bosses', 'routes', 'rares', 'climb'], why: 'the world: every zone, quest, dungeon and boss number can move (every route played), and the 1→60 climb with them' },
  { paths: ['src/content/index.ts', 'src/content/talent-rules.ts'], blocks: ['zone', 'combat', 'dungeons', 'climb'], why: 'buildContent, which puts together everything the sim reads, and the talent gates the climb’s hero spends points by' },
  {
    paths: ['src/styles/main.css', 'src/styles/main/common/base.css', 'src/styles/main/common/windows.css', 'src/styles/main/common/framed-windows.css', 'src/styles/main/common/client-buttons.css', 'src/styles/main/common/buttons-drawn.css', 'src/styles/main/common/red-buttons-*.css', 'src/styles/main/common/scroll-bar.css', 'src/styles/main/common/tabs.css', 'src/styles/main/common/edit-box.css', 'src/styles/main/common/checkboxes.css', 'src/styles/main/common/dropdowns.css', 'src/styles/main/common/stray-rule.css', 'src/styles/main/common/hud-cover.css', 'src/styles/main/common/popups.css', 'src/styles/main/common/ui-resolution.css'],
    e2e: [...STORIES, 'wide', 'bar', 'bag-drag', 'window-rebuilds'],
    why: 'shared chrome (frames, buttons, tabs, scroll bars): the stories open every window, wide checks the layout, bar and bag-drag the controls, window-rebuilds that an open window is not rebuilt for nothing',
  },

  /* ---------- the specs themselves ---------- */
  { paths: ['tests/e2e/playthrough/steps/**'], e2e: [...STORIES], why: 'the test steps of the stories (a step reruns its own story, see testSpecs)' },

  /* ---------- UI: windows and their styles ---------- */
  { paths: ['src/ui/guild.ts', 'src/ui/recruit.ts', 'src/ui/sort.ts', 'src/ui/profile.ts', 'src/styles/main/guild/guild.css'], e2e: ['story-guild', 'rival-guilds'], why: 'the guild window (the guild story holds its steps) and the other guilds' },
  { paths: ['src/ui/inspect.ts', 'src/ui/inspect-build.ts', 'src/ui/profile-tab.ts', 'src/styles/main/inspect-profile/inspect-profile.css'], e2e: ['story-guild', 'story-dungeon', 'rival-guilds'], why: 'the Inspect window, which shows another guild, its Talents tab and its Profil tab' },
  { paths: ['src/ui/talent-tree.ts'], e2e: ['talents', 'story-guild', 'story-dungeon'], why: 'the talent tree drawn by the talent window and the Inspect window' },
  { paths: ['src/ui/sheet-tips.ts'], e2e: ['character-sheets', 'story-dungeon', 'story-windows'], why: 'the character sheets’ cells: the ellipsis and their tooltips' },
  { paths: ['src/ui/unit-menu.ts', 'src/styles/main/unit-frames/unit-menu.css'], e2e: ['story-guild', 'story-dungeon', 'rival-guilds', 'raid', 'queue-eye'], why: 'the unit menu, on the party frames, the raid seats and the guild rows, and its « Profil » window' },
  { paths: ['src/ui/raid.ts', 'src/ui/raid-frames.ts', 'src/styles/main/raid/raid.css', 'src/styles/main/raid/raid-frames.css'], e2e: ['raid', 'wipe-rest', 'dungeon-ten'], why: 'the raid card and the raid frames (a ten-player dungeon shows them too)' },
  { paths: ['src/sim/queue.ts', 'src/ui/queue-indicator.ts', 'src/ui/queue-model.ts', 'src/ui/run-tracker.ts'], e2e: ['dungeon-ten', 'story-dungeon', 'queue-eye'], why: 'the finder’s seats, its queue indicator and the run tracker of a dungeon made for ten' },
  { paths: ['src/styles/main/group/ready-check.css', 'src/styles/main/group/dungeon-ready.css', 'src/ui/queue-indicator.ts'], e2e: ['story-dungeon', 'rival-guilds'], why: 'the dungeon queue, the proposal and the ready check (the dungeon story)' },
  { paths: ['src/ui/bg-*.ts', 'src/render/bg-scene.ts', 'src/styles/main/bg/**'], e2e: ['battleground', 'story-dungeon', 'queue-eye'], why: 'the battlegrounds’ windows: the finder’s tab, the map and the score board' },
  { paths: ['src/ui/stancebar.ts', 'src/styles/main/action-bar/stance-bar.css'], e2e: ['stancebar', 'bar', 'polymorph'], why: 'the stance bar over the action bar' },
  { paths: ['src/ui/combo.ts', 'src/ui/combo-layout.ts'], e2e: ['polymorph', 'bar-state'], why: 'the combo points on the target frame' },
  { paths: ['src/ui/spellbook.ts', 'src/ui/spellbook-model.ts', 'src/ui/spell-drag.ts', 'src/ui/spell-text.ts', 'src/ui/aura-text.ts', 'src/ui/spell-tip.ts', 'src/ui/posture-model.ts'], e2e: ['story-zone', 'story-creation', 'poisons', 'bar', 'level-up'], why: 'the spellbook, its tabs, the spell tooltips and the postures' },
  { paths: ['src/styles/main/spellbook/spellbook.css', 'src/styles/main/action-bar/micro-buttons.css', 'src/styles/main/action-bar/menubar.css', 'src/styles/main/action-bar/cast-bar.css'], e2e: ['story-zone', 'story-town', 'story-windows', ...BAR], why: 'the action bar, the micro menu, the cast bar and the spellbook styles' },
  { paths: ['src/ui/help.ts', 'src/styles/main/help/help.css'], e2e: ['bar', 'lessons-flow'], why: 'the Aide window (bar.spec opens it, lessons-flow.spec replays a lesson from it)' },
  { paths: ['src/ui/tour.ts', 'src/ui/tips-model.ts', 'src/ui/unlocks.ts', 'src/ui/lessons/**', 'src/styles/main/tour/tour.css', 'tests/e2e/lessons/**'], e2e: ['lessons', 'lessons-flow', 'bar', 'offline', 'story-creation'], why: 'the lessons: the tour engine, each lesson played step by step, when they play and what the screen holds back' },
  { paths: ['src/ui/road-moment.ts', 'src/ui/road-moment-model.ts', 'src/styles/main/road-moment/road-moment.css'], e2e: ['road-moments', 'outing-route', 'story-zone'], why: 'the « Sur la route » frame' },
  { paths: ['src/ui/release.ts', 'src/ui/release-model.ts', 'src/styles/main/release/release.css'], e2e: ['death-release', 'story-zone', 'lessons'], why: 'the « Libérer l’esprit » popup and the death recap' },
  { paths: ['src/ui/talents.ts', 'src/ui/talent-text.ts', 'src/ui/talent-pending.ts', 'src/styles/main/talents/talents.css'], e2e: ['talents', 'bar', 'window-rebuilds'], why: 'the talent window, its tooltip text and its micro button' },
  { paths: ['src/ui/bag-drag.ts', 'src/ui/bag-layout.ts', 'src/ui/confirm.ts', 'src/ui/sweep.ts', 'src/styles/main/bags/bag*.css', 'src/styles/main/bags/backpack.css'], e2e: ['bag-drag', 'bags-and-items', 'bar', 'enchanting'], why: 'the bag window, the bag strip, dragging items and the confirmation popup (destroy, replace an enchantment)' },
  { paths: ['src/ui/item-card.ts', 'src/ui/tooltip.ts', 'src/styles/main/common/item-tooltip.css'], e2e: ['story-windows', 'story-dungeon', 'bags-and-items', 'enchanting', 'bar'], why: 'item cards and tooltips' },
  { paths: ['src/ui/trade.ts', 'src/ui/trade-buttons.ts', 'src/styles/main/minimap/trade-buttons.css', 'src/styles/main/trade-skill/trade-*.css'], e2e: [...TRADES, 'bar', 'dropdowns'], why: 'the trade-skill window and the minimap profession buttons' },
  { paths: ['src/ui/town.ts', 'src/styles/main/town/town*.css', 'src/styles/main/town/emissary-stables.css', 'src/styles/main/town/supplies.css'], e2e: ['story-town', 'story-guild', 'story-windows', ...TRADES, 'bags-and-items', 'offline', 'quartermaster'], why: 'the Town window and its tabs (inn, merchants, emissaries, trainers, dummy)' },
  { paths: ['src/ui/offline.ts', 'src/ui/offline-travel.ts', 'src/styles/main/offline/offline.css'], e2e: ['offline', 'story-creation', 'zone-loop-screens'], why: 'the offline summary' },
  { paths: ['src/ui/character.ts', 'src/ui/honor.ts', 'src/styles/main/honor/honor.css', 'src/ui/racial-rows.ts', 'src/styles/main/character/character-sheet.css', 'src/styles/main/character/paper-doll-side.css', 'src/styles/main/town/mannequin.css'], e2e: ['character-sheets', 'honor', 'story-windows', 'story-dungeon', 'bag-drag', 'story-creation'], why: 'the character sheet and its paper doll, and the racial rows it shares with the creation screen' },
  { paths: ['src/ui/buffs.ts', 'src/ui/buffs-model.ts', 'src/styles/main/unit-frames/buffs.css'], e2e: ['alchemy', 'party-frames', 'story-zone'], why: 'the buff rows on the frames' },
  { paths: ['src/ui/frame-text.ts', 'src/ui/plates.ts', 'src/ui/meter.ts', 'src/styles/main/unit-frames/unit-frames.css', 'src/styles/main/unit-frames/party-badges.css', 'src/styles/main/unit-frames/target-frame.css', 'src/styles/main/unit-frames/plates.css', 'src/styles/main/unit-frames/dps-meter.css', 'src/styles/main/unit-frames/fight-numbers.css', 'src/styles/main/unit-frames/group-arrow.css', 'src/styles/main/unit-frames/pet.css'], e2e: FRAMES, why: 'unit frames, name plates, the DPS meter and the fight numbers' },
  { paths: ['src/ui/pvp.ts'], e2e: ['pvp', 'hidden-units', 'riders-and-partners', 'story-zone'], why: 'enemy players on the road' },
  { paths: ['src/ui/login.ts', 'src/ui/charselect.ts', 'src/ui/create.ts', 'src/ui/game-menu.ts', 'src/ui/notes.ts', 'src/ui/version.ts', 'src/ui/language.ts', 'src/styles/main/glue/login.css', 'src/styles/main/glue/char-select.css', 'src/styles/main/glue/creation.css', 'src/styles/main/glue/glue.css', 'src/styles/main/glue/game-menu.css', 'src/styles/main/glue/release-notes.css'], e2e: [...SELECT, 'language'], why: 'login, character select and creation, the Game Menu and the release notes (the creation story, the 21:9 layout, the save migration)' },
  { paths: ['src/ui/dropdown.ts', 'src/ui/dropdown-model.ts', 'src/styles/main/common/dropdowns.css'], e2e: ['dropdowns', 'story-dungeon', 'calendar', 'guild-orders', 'enchanting', 'save-migration'], why: 'the game’s dropdown component (every window’s list)' },
  { paths: ['src/ui/finder.ts', 'src/styles/main/finder/finder*.css'], e2e: ['story-dungeon', 'story-windows', 'raid', 'save-migration', 'dropdowns'], why: 'the dungeon finder (the raid specs start from it)' },
  { paths: ['src/ui/chat.ts', 'src/styles/main/chat/chat.css'], e2e: ['story-zone', 'raid', 'wipe-rest', 'stancebar'], why: 'the chat, which the layout specs keep room for' },
  { paths: ['src/ui/overlays.ts', 'src/styles/main/group/overlays.css', 'src/styles/main/group/summary*.css', 'src/styles/main/loot/loot-rolls.css'], e2e: ['story-dungeon', 'raid', 'rival-guilds'], why: 'the group overlays: invitation, rolls, summary' },
  { paths: ['src/ui/goal.ts', 'src/ui/goal-model.ts', 'src/ui/outing-summary.ts', 'src/styles/main/outing-summary/outing-summary*.css', 'src/styles/main/goal/goal*.css'], e2e: ['outing-route', 'story-zone', 'story-town', 'story-windows'], why: 'the goal window (Objectif de la sortie) and the summary back home' },
  { paths: ['src/ui/outing.ts', 'src/ui/outing-route.ts', 'src/ui/route-text.ts', 'src/styles/main/outing/outing*.css'], e2e: ['outing-route', 'story-zone', 'story-town', 'story-windows', 'pvp', 'bags-and-items', 'walk-views', 'zone-loop-screens'], why: 'the outing bar and its gear' },
  { paths: ['src/ui/loot-window.ts', 'src/styles/main/loot/loot-window.css'], e2e: ['story-zone', 'gathering', 'dungeon-loot'], why: 'the loot window, the pointer and the right click over what sparkles' },
  { paths: ['src/ui/worldmap.ts', 'src/ui/map-marks.ts', 'src/ui/map-order.ts', 'src/ui/map-travel.ts', 'src/ui/map-zoom.ts', 'src/ui/dock-icon.ts', 'src/styles/main/world-map/world-map*.css', 'src/styles/main/world-map/map-frame.css', 'src/styles/main/minimap/minimap.css'], e2e: ['story-windows', 'bar', 'raid', 'wipe-rest', 'walk-views', 'zone-loop-screens'], why: 'the world map and the minimap' },
  {
    paths: ['src/ui/quests.ts', 'src/ui/quest-lines.ts', 'src/ui/quest-tracker.ts', 'src/ui/quest-where.ts', 'src/ui/giver.ts', 'src/ui/achievements.ts', 'src/ui/ach-toast.ts', 'src/ui/adventure.ts', 'src/ui/ding.ts', 'src/ui/dummy.ts', 'src/ui/combat-log.ts', 'src/ui/run-tracker.ts', 'src/ui/wishlist.ts', 'src/ui/hold.ts', 'src/ui/cursor.ts', 'src/ui/skin.ts', 'src/styles/main/quests/quest*.css', 'src/styles/main/achievements/achievement*.css', 'src/styles/main/adventure/adventure.css', 'src/styles/main/level-up/level-up.css', 'src/styles/main/common/zone-list.css', 'src/styles/main/common/money.css', 'src/styles/main/group/scoreboard.css', 'src/styles/main/loot/loot-history-title.css', 'src/styles/main/phone-hint/phone-hint.css'],
    e2e: ['story-zone', 'story-windows', 'level-up', 'quest-group', 'zone-loop-screens', 'dropdowns'],
    why: 'windows only the stories open (quests, achievements, Aventure, level-up, tracker, dummy)',
  },
  { paths: ['src/workshop*.ts', 'src/workshop*', 'src/styles/workshop*.css'], e2e: ['sprite-workshop'], why: 'the sprite workshop page' },

  /* ---------- render: the canvases ---------- */
  { paths: ['src/render/combat.ts', 'src/render/monsters.ts', 'src/render/actor.ts', 'src/render/body.ts', 'src/render/sheet.ts', 'src/render/juice.ts'], e2e: ['story-zone', 'story-dungeon', 'polymorph', 'bar-state', 'hidden-units', 'riders-and-partners'], why: 'fight drawing, the creatures and the heroes' },
  { paths: ['src/render/spell-fx.ts', 'src/render/fx-director.ts', 'src/render/pixelfx/**', 'src/fx/**', 'src/render/ding-fx.ts', 'src/render/ach-fx.ts', 'src/render/hand-points.*'], e2e: ['story-zone', 'story-windows', 'polymorph', 'lasting-marks'], why: 'spell and level-up effects' },
  { paths: ['src/render/power.ts'], e2e: ['power-bar', 'hidden-units', 'bar-state'], why: 'the power bars' },
  { paths: ['src/render/zone-scene.ts', 'src/render/scene.ts', 'src/render/walk.ts', 'src/render/party-moves.ts', 'src/render/road-*.ts', 'src/render/lift-ride.ts', 'src/render/dock-tower.ts', 'src/render/dock-pier.ts', 'src/render/water.ts', 'src/render/water-fx.ts', 'src/render/scene-zone.ts', 'src/assets/zone-areas.ts', 'src/render/arena.ts', 'src/render/run-foes.ts', 'src/render/rest-pose.ts', 'src/render/foe-looks.ts'], e2e: ['story-zone', 'wide', 'riders-and-partners', 'hidden-units', 'pvp', 'wipe-rest', 'raid', 'dungeon-ten', 'dungeon-loot', 'road-swim-lift', 'dock-wait', 'scene-zone'], why: 'the road scene: who walks, who is met, the arena (21:9 width too)' },
  { paths: ['src/render/ghost-wisp.ts'], e2e: ['death-release', 'story-zone', 'wide'], why: 'the night elf’s wisp ghost on the road' },
  { paths: ['src/render/dungeon-map.ts', 'src/render/instance-ambient.ts'], e2e: ['story-dungeon', 'raid', 'wipe-rest', 'wide'], why: 'dungeon and raid scenes' },
  { paths: ['src/render/town-*.ts', 'src/render/inn-scene.ts', 'src/render/dummy-yard.ts', 'src/render/flight.ts', 'src/render/teleport.ts'], e2e: ['story-town', 'story-windows', 'trade-window', 'wide', 'zone-title'], why: 'the Town street, flights and teleports' },
  { paths: ['src/render/glue-*.ts'], e2e: SELECT, why: 'the login and character-select scenes' },
  { paths: ['src/render/minimap.ts', 'src/render/world-map.ts', 'src/render/zone-marks.ts', 'src/render/trip-walk.ts', 'src/render/clock.ts'], e2e: ['story-windows', 'bar', 'walk-views'], why: 'the minimap, the world map and the clock' },
  { paths: ['src/render/totem-*.ts'], e2e: ['riders-and-partners', 'pvp'], why: 'totems of partners and enemy players' },
  { paths: ['src/render/events.ts', 'src/render/pixel.ts', 'src/render/slots.ts'], e2e: ['story-zone', 'wide'], why: 'canvas plumbing every scene uses' },

  /* ---------- sim: the numbers a block measures, the mechanics a spec plays ---------- */
  {
    paths: ['src/sim/game.ts', 'src/sim/headless.ts', 'src/sim/rng.ts', 'src/sim/commands.ts', 'src/sim/events.ts', 'src/sim/types.ts', 'src/sim/text.ts', 'src/sim/config.ts', 'src/sim/config/tickMs.ts', 'src/sim/resume.ts'],
    e2e: [...STORIES, 'save-migration'],
    blocks: ['zone', 'combat', 'dungeons', 'climb'],
    why: 'the core of the sim: every outing runs through it, and the 1→60 climb',
  },
  { paths: ['src/save/**'], e2e: ['story-creation', 'save-migration', 'one-tab'], blocks: ['zone'], why: 'the save: migration, sanitizing, and the one tab that writes it' },
  {
    paths: ['src/sim/player.ts', 'src/sim/hero.ts', 'src/sim/racial-world.ts', 'src/sim/stats.ts', 'src/sim/scale.ts', 'src/sim/levels.ts', 'src/sim/config/player.ts', 'src/sim/config/scale.ts', 'src/sim/config/levels.ts', 'src/sim/config/heroName.ts', 'src/sim/config/roster.ts', 'src/sim/names.ts', 'src/content/base.json'],
    e2e: ['story-creation', 'story-windows', 'character-sheets'],
    blocks: ['zone', 'zone-class', 'zone-race', 'zones', 'combat', 'class-gear', 'climb'],
    why: 'the hero, the genre numbers (XP curve, levels, stats), classes and races: the 1→60 climb’s pace',
  },
  {
    paths: ['src/sim/zone.ts', 'src/sim/zone/**', 'src/sim/flights.ts', 'src/sim/towns.ts', 'src/sim/config/towns.ts', 'src/sim/road.ts', 'src/sim/explore.ts', 'src/sim/map.ts', 'src/sim/quests.ts', 'src/sim/quest-items.ts', 'src/sim/quest-group.ts', 'src/sim/quest-text.ts', 'src/sim/turnin.ts', 'src/sim/config/zone.ts', 'src/sim/config/explore.ts'],
    e2e: ['story-zone', 'story-town', 'quest-group'],
    blocks: ['zone', 'zone-grouped', 'outing-length', 'zones', 'climb'],
    why: 'zone play: the road, outings, quests and their turn-ins, what the 1→60 climb is made of',
  },
  { paths: ['src/sim/goals.ts'], e2e: ['story-town', 'offline', 'trade-window'], blocks: ['zone', 'offline'], why: 'the Town goals the summary and the tracker offer' },
  { paths: ['src/sim/rares.ts', 'src/sim/config/rare.ts'], e2e: ['story-windows'], blocks: ['rares', 'climb'], why: 'the rare spawns and their collection (fought on the climb’s roads, their purses)' },
  { paths: ['src/sim/spawn-state.ts'], e2e: ['story-windows'], blocks: ['zone', 'climb'], why: 'the spawn points down per zone (the fights an outing meets, their respawns)' },
  { paths: ['src/sim/mount.ts', 'src/sim/config/mount.ts'], e2e: ['riders-and-partners', 'trade-window'], blocks: ['zone', 'rep', 'climb'], why: 'mounts and their prices (the climb’s mount arm buys one)' },
  { paths: ['src/sim/group-kick.ts'], e2e: ['story-zone', 'story-dungeon', 'raid'], blocks: ['rolls', 'dungeons', 'climb'], why: 'the kick votes (the climb’s dungeon arm): the finder’s (the ninja’s, the group’s on the hero), the zone group’s and the raid’s seat' },
  { paths: ['src/sim/loot.ts', 'src/sim/loot-conditions.ts', 'src/sim/commission.ts', 'src/sim/loot-table.ts', 'src/sim/loot-window.ts', 'src/sim/config/loot.ts', 'src/sim/wishlist.ts', 'src/sim/config/wishlist.ts'], e2e: ['story-zone', 'story-dungeon', 'gathering'], blocks: ['rolls', 'dungeons', 'set', 'climb'], why: 'loot tables, rolls and the wishlist: the climb’s gear and gold (the set farm is heavy)' },
  { paths: ['src/sim/combat/**', 'src/sim/config/combat.ts', 'src/sim/config/racials.ts', 'src/sim/config/crit.ts', 'src/sim/combat-party.ts', 'src/sim/combat-log.ts', 'src/sim/death-recap.ts', 'src/sim/auras.ts', 'src/sim/battle-rez.ts', 'src/sim/regen.ts', 'src/sim/bar.ts', 'src/sim/known.ts', 'src/sim/uses.ts', 'src/sim/posture.ts', 'src/sim/potion.ts', 'src/sim/stones.ts'], e2e: ['poisons', 'polymorph', 'bar-state', 'stancebar', 'death-release'], blocks: ['combat', 'bosses', 'routes', 'gear', 'class-gear', 'dungeons', 'climb'], why: 'the fight engine, spells, auras and the bar rotation: every fight of the climb and of the routes' },
  { paths: ['src/sim/hand.ts', 'src/sim/config/emergency.ts', 'src/styles/main/hand/hand.css'], e2e: ['hand-fight', 'bar-state'], blocks: ['combat', 'dungeons', 'climb'], why: 'the hero’s interrupt and emergency cooldowns by hand: a click casts through the fight’s own path' },
  { paths: ['src/sim/poisons.ts'], e2e: ['poisons', 'bar-state'], blocks: ['combat', 'class-gear', 'climb'], why: 'rogue poisons (the rogues of the climb’s dungeon groups and its enemy players)' },
  { paths: ['src/sim/bar-cells.ts', 'src/sim/bar-state.ts'], e2e: BAR, why: 'what the action bar cells show' },
  { paths: ['src/ui/pet-window.ts', 'src/ui/pet-pane.ts', 'src/styles/main/pet/pet.css'], e2e: ['pet-tame', 'riders-and-partners'], blocks: ['combat', 'dungeons', 'climb'], why: 'the Familier window and its pane' },
  { paths: ['src/sim/pet.ts', 'src/sim/hunter-pet.ts', 'src/sim/config/pet.ts', 'src/sim/totems.ts'], e2e: ['riders-and-partners', 'polymorph'], blocks: ['combat', 'dungeons', 'climb'], why: 'pets and totems in fights (the climb’s dungeon groups field them)' },
  { paths: ['src/sim/dummy.ts', 'src/sim/config/dummy.ts'], e2e: ['story-town'], blocks: ['combat'], why: 'the training dummy' },
  { paths: ['src/sim/guild.ts', 'src/sim/guild-farm.ts', 'src/sim/config/guild.ts', 'src/sim/config/rivals.ts', 'src/sim/members.ts', 'src/sim/mastery.ts', 'src/sim/config/mastery.ts', 'src/sim/config/tags.ts', 'src/sim/config/traits.ts'], e2e: ['story-guild', 'rival-guilds'], blocks: ['guild', 'guild-run', 'traits', 'raid'], why: 'the guild, its members, mastery and tags (the weekly raid is heavy)' },
  { paths: ['src/sim/mastery.ts', 'src/sim/config/mastery.ts'], blocks: ['climb'], why: 'mastery times every person’s reactions in a fight, the climb’s hero and their dungeon groups included' },
  { paths: ['src/sim/rivals.ts'], e2e: ['rival-guilds', 'story-guild'], blocks: ['guild'], why: 'the world’s other guilds' },
  { paths: ['src/sim/calendar.ts', 'src/sim/config/calendar.ts'], e2e: ['calendar', 'story-guild', 'raid'], blocks: ['guild', 'calendar', 'raid'], why: 'the guild calendar: sign-ups and the raid night’s presence' },
  { paths: ['src/ui/calendar.ts', 'src/ui/calendar-model.ts', 'src/styles/main/guild/calendar.css'], e2e: ['calendar', 'story-guild', 'dropdowns'], why: 'the guild window’s calendar tab' },
  { paths: ['src/sim/run.ts', 'src/sim/rest-heals.ts', 'src/sim/draws.ts', 'src/sim/queue.ts', 'src/sim/config/dungeon.ts', 'src/sim/config/queue.ts'], e2e: ['story-dungeon', 'raid', 'wipe-rest'], blocks: ['dungeons', 'dungeons-high', 'routes', 'rolls', 'guild-run', 'offspec', 'raid', 'offline', 'climb'], why: 'dungeon runs and the finder’s queue (every route played, the climb’s dungeon arm; raid and offline play them too, heavy)' },
  { paths: ['src/sim/rez.ts'], e2e: ['death-release', 'story-dungeon', 'wipe-rest'], blocks: ['zone', 'dungeons', 'climb'], why: 'the rez after a won fight: its cast, its mana and what the fallen rise with, in the zone and at a dungeon’s breaks' },
  { paths: ['src/sim/raid.ts', 'src/sim/raid-comp.ts', 'src/sim/raid-night.ts', 'src/sim/prepared.ts', 'src/sim/raid-roles.ts', 'src/sim/resist-gear.ts', 'src/sim/config/raid.ts'], e2e: ['raid', 'wipe-rest'], blocks: ['raid', 'bosses'], why: 'the weekly raid (heavy) and its bosses' },
  { paths: ['src/sim/config/offSpec.ts', 'src/sim/config/respec.ts', 'src/sim/trainer.ts', 'src/sim/talents.ts'], e2e: ['story-town'], blocks: ['offspec', 'climb'], why: 'off-spec play, respec, the class trainer and the talents: the climb’s trainer bill and the points its hero spends' },
  { paths: ['src/sim/offline.ts', 'src/sim/habit.ts', 'src/sim/config/offline.ts'], e2e: ['offline', 'background-tab'], blocks: ['offline'], why: 'the offline catch-up (the block is heavy)' },
  { paths: ['src/sim/pvp.ts', 'src/sim/config/pvp.ts'], e2e: ['pvp', 'hidden-units', 'riders-and-partners'], blocks: ['pvp', 'climb'], why: 'world PvP, met on the climb’s roads (the pvp block is heavy)' },
  { paths: ['src/sim/bg/**', 'src/sim/config/bg.ts'], e2e: ['battleground'], blocks: ['bg', 'bg-full'], why: 'the battleground engine and Arathi Basin’s rules: the matches’ win rate, length, honor and CPU (the bg-full block is heavy)' },
  { paths: ['src/sim/quartermaster.ts'], e2e: ['quartermaster', 'emissaries', 'story-town'], blocks: ['honor', 'gear', 'climb'], why: 'the PvP quartermaster: rank gear for gold, the rank asked at each equip' },
  { paths: ['src/sim/honor.ts', 'src/sim/config/honor.ts'], e2e: ['pvp', 'honor', 'character-sheets', 'offline'], blocks: ['honor', 'pvp', 'climb'], why: 'honor: the road PvP’s pay, the weekly settle and the ranks (the pvp block is heavy)' },
  { paths: ['src/sim/professions.ts', 'src/sim/config/professions.ts'], e2e: ['gathering', 'trade-window'], blocks: ['professions'], why: 'gathering professions (the block is heavy)' },
  { paths: ['src/sim/artisans.ts', 'src/sim/config/artisans.ts', 'src/ui/trade-orders.ts'], e2e: [...TRADES, 'story-guild', 'offline', 'dropdowns'], blocks: ['guild', 'professions', 'reputation'], why: 'guild crafters: people’s crafts, the orders with them and their delivery (the professions and reputation blocks are heavy)' },
  { paths: ['src/sim/crafting.ts', 'src/sim/config/crafting.ts', 'src/sim/goods.ts', 'src/sim/exchange.ts', 'src/sim/enchant.ts', 'src/sim/forge.ts'], e2e: TRADES, blocks: ['professions', 'reputation'], why: 'crafting, goods, the emissary class exchanges, enchanting and the forge (both blocks are heavy)' },
  { paths: ['src/sim/buffs.ts', 'src/sim/config/buffs.ts', 'src/sim/config/potion.ts', 'src/sim/config/supplies.ts'], e2e: ['alchemy', 'enchanting'], blocks: ['meals', 'dungeons', 'climb'], why: 'food, drink, potions and timed buffs: the climb’s supplies bill' },
  { paths: ['src/sim/rep.ts', 'src/sim/reputation.ts', 'src/sim/config/rep.ts', 'src/sim/config/reputation.ts', 'src/sim/attunement.ts', 'src/sim/emissary.ts'], e2e: ['emissaries', 'story-town'], blocks: ['rep', 'reputation', 'climb'], why: 'the hero’s reputation (the innkeeper’s and the Forge’s prices) and the factions (the full reputation block is heavy)' },
  { paths: ['src/sim/items.ts', 'src/sim/item-value.ts', 'src/sim/mate-gear.ts', 'src/sim/config/gear.ts', 'src/sim/config/weights.ts', 'src/sim/config/wear.ts', 'src/sim/config/repair.ts'], e2e: ['bags-and-items', 'character-sheets'], blocks: ['gear', 'class-gear', 'meals', 'zone', 'climb'], why: 'items, gear and durability: the climb’s gear and repairs' },
  { paths: ['src/sim/sets.ts'], e2e: ['bags-and-items'], blocks: ['set', 'class-gear', 'climb'], why: 'item sets, worn on the climb too (the Dungeon Set block is heavy)' },
  { paths: ['src/sim/bags.ts', 'src/sim/bag-cells.ts', 'src/sim/config/bag.ts', 'src/sim/config/bags.ts'], e2e: ['bag-drag', 'bags-and-items'], blocks: ['bags', 'climb'], why: 'bags and their cells: the room that sets when the climb’s outings end (« hearth when full »)' },
  { paths: ['src/sim/achievements.ts'], e2e: ['story-windows'], why: 'achievements (step 10)' },
];

/* ---------- matching ---------- */

const globCache = new Map<string, RegExp>();

/** A path pattern as a regex: `**` crosses folders, `*` stays in one, a trailing `/` is a prefix, no wildcard is exact. */
export function globToRegExp(pattern: string): RegExp {
  let re = globCache.get(pattern);
  if (re) return re;
  const prefix = pattern.endsWith('/');
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*' && pattern[i + 1] === '*') {
      if (pattern[i + 2] === '/') {
        out += '(?:.*/)?';
        i += 2;
      } else {
        out += '.*';
        i += 1;
      }
    } else if (c === '*') out += '[^/]*';
    else out += c.replace(/[.+^${}()|[\]\\?]/g, '\\$&');
  }
  re = new RegExp(`^${out}${prefix ? '.*' : ''}$`);
  globCache.set(pattern, re);
  return re;
}

export const matches = (path: string, pattern: string): boolean => globToRegExp(pattern).test(path);

const norm = (p: string): string => p.replace(/\\/g, '/').replace(/^\.\//, '');

/**
 * The specs a path inside tests/e2e names by itself: a spec file is itself, a playthrough test step is the story it belongs to.
 * null: not one.
 */
function testSpecs(path: string): string[] | null {
  const spec = /^tests\/e2e\/([^/]+)\.spec\.ts$/.exec(path);
  if (spec) return [spec[1]];
  const step = /^tests\/e2e\/playthrough\/steps\/(\d\d)-/.exec(path);
  if (step) return [STORY_OF_STEP(Number(step[1]))];
  if (path.startsWith('tests/e2e/playthrough/steps/')) return [...STORIES];
  return null;
}

/** Whether a changed path is one of the UI lane's: when no rule maps it, the zone story is the smoke test. */
const isUiPath = (p: string): boolean => /^src\/(ui|render|styles|fx)\//.test(p) || p.startsWith('src/workshop');
/** The sim lane's: when no rule maps it, the default light blocks are the smoke test. */
const isSimPath = (p: string): boolean => /^src\/(sim|save|content)\//.test(p);

export interface Scope {
  /** The unit tests to run: `all`, or only the files that guard the docs, notes and fragments when nothing else changed. */
  unit: 'all' | string[];
  e2e: 'all' | string[];
  /** Light blocks to run, in first-seen order. */
  blocks: string[];
  /** Heavy blocks the changed paths touch: not run. */
  heavySkipped: string[];
  /** One line a rule (or fallback) that fired: what, why. */
  reasons: string[];
}

/** What the changed paths (repo-relative, `/` or `\`) have to be replayed against. */
export function scopeOf(changedPaths: readonly string[]): Scope {
  let all = false;
  const e2e = new Set<string>();
  const blocks = new Set<string>();
  const heavy = new Set<string>();
  const reasons: string[] = [];
  const note = (s: string) => {
    if (!reasons.includes(s)) reasons.push(s);
  };
  for (const raw of changedPaths) {
    const path = norm(raw);
    if (!path) continue;
    const own = testSpecs(path);
    if (own) {
      for (const s of own) e2e.add(s);
      note(`${path}: ${own.join(', ')} (a changed test replays itself)`);
      continue;
    }
    const hits = SCOPE.filter((r) => r.paths.some((p) => matches(path, p)));
    // tests/e2e/** (the shared fixture and helpers) must not turn a spec file into « all »: handled above.
    for (const r of hits) {
      if (r.e2e === 'all') all = true;
      else for (const s of r.e2e ?? []) e2e.add(s);
      for (const b of r.blocks ?? []) (HEAVY_BLOCKS.includes(b) ? heavy : blocks).add(b);
      note(`${path}: ${r.why}`);
    }
    if (hits.length === 0) {
      if (isUiPath(path)) {
        e2e.add('story-zone');
        note(`${path}: no rule for this UI file, the zone story is the smoke test (unmapped)`);
      } else if (isSimPath(path)) {
        for (const b of DEFAULT_SIM_BLOCKS) blocks.add(b);
        note(`${path}: no rule for this sim file, ${DEFAULT_SIM_BLOCKS.join(', ')} as a smoke test (unmapped)`);
      } else {
        note(`${path}: no rule, check and the unit tests only (unmapped)`);
      }
    }
  }
  const paths = changedPaths.map(norm).filter(Boolean);
  const docsOnly = paths.length > 0 && paths.every((p) => !testSpecs(p) && NOTHING_PATHS.some((g) => matches(p, g)));
  return { unit: docsOnly ? [...DOCS_UNIT_TESTS] : 'all', e2e: all ? 'all' : [...e2e].sort(), blocks: [...blocks], heavySkipped: [...heavy], reasons };
}

/* ---------- the plan: scope + the flags + what exists ---------- */

export interface PlanOptions {
  /** `--full`: the full e2e and no balance (unless `blocks`). */
  full?: boolean;
  /** `--e2e`: `all`, `none` or a comma list of spec basenames; overrides the scope. */
  e2e?: string;
  /** `--blocks`: `none` or a comma list (heavy ones allowed); overrides the scope. */
  blocks?: string;
}

export interface Plan {
  /** `all`, or the test files to run (a docs-only change). */
  unit: 'all' | string[];
  /** `all`: the full e2e. */
  e2e: 'all' | 'none' | string[];
  /** Specs the scope named that are not on disk: skipped with a warning. */
  missingSpecs: string[];
  blocks: string[];
  heavySkipped: string[];
  reasons: string[];
  /** Where the e2e and blocks decisions came from. */
  source: { e2e: 'scope' | 'flag' | 'full'; blocks: 'scope' | 'flag' | 'full' };
}

const list = (v: string): string[] => v.split(',').map((x) => x.trim()).filter(Boolean);

/** The scope with the flags applied and the missing specs set aside. `exists(basename)`: whether tests/e2e/<basename>.spec.ts is there. */
export function planFor(changed: readonly string[], opts: PlanOptions, exists: (spec: string) => boolean): Plan {
  const scope = scopeOf(changed);
  let e2e: Plan['e2e'];
  let e2eSource: Plan['source']['e2e'] = 'scope';
  if (opts.e2e !== undefined) {
    e2eSource = 'flag';
    e2e = opts.e2e === 'all' ? 'all' : opts.e2e === 'none' ? 'none' : list(opts.e2e);
  } else if (opts.full) {
    e2eSource = 'full';
    e2e = 'all';
  } else e2e = scope.e2e;
  const missingSpecs: string[] = [];
  if (Array.isArray(e2e)) {
    const found = e2e.filter((s) => exists(s) || (missingSpecs.push(s), false));
    e2e = found.length ? found : 'none';
  }

  let blocks: string[];
  let heavySkipped: string[];
  let blocksSource: Plan['source']['blocks'] = 'scope';
  if (opts.blocks !== undefined) {
    blocksSource = 'flag';
    blocks = opts.blocks === 'none' ? [] : list(opts.blocks);
    heavySkipped = [];
  } else if (opts.full) {
    blocksSource = 'full';
    blocks = [];
    heavySkipped = scope.heavySkipped;
  } else {
    blocks = scope.blocks;
    heavySkipped = scope.heavySkipped;
  }
  return { unit: opts.full ? 'all' : scope.unit, e2e, missingSpecs, blocks, heavySkipped, reasons: scope.reasons, source: { e2e: e2eSource, blocks: blocksSource } };
}

/** The plan as the lines integrate prints before running anything. */
export function planLines(plan: Plan, changedCount: number): string[] {
  const out: string[] = [`${changedCount} changed path${changedCount === 1 ? '' : 's'}; the plan after check:`];
  out.push(`  unit tests: ${plan.unit === 'all' ? 'all' : `${plan.unit.length} files (docs-only change)`}`);
  const e2e = plan.e2e === 'all' ? 'the FULL e2e' : plan.e2e === 'none' ? 'none' : plan.e2e.join(', ');
  out.push(`  e2e specs : ${e2e}${plan.source.e2e === 'flag' ? ' (--e2e)' : plan.source.e2e === 'full' ? ' (--full)' : ''}`);
  for (const s of plan.missingSpecs) out.push(`  !! tests/e2e/${s}.spec.ts does not exist here: skipped`);
  out.push(`  balance   : ${plan.blocks.length ? plan.blocks.join(', ') : 'none'}${plan.source.blocks === 'flag' ? ' (--blocks)' : ''}`);
  if (plan.heavySkipped.length) out.push(`  not run (heavy): ${plan.heavySkipped.join(', ')} — at release, or \`--blocks ${plan.heavySkipped.join(',')}\``);
  if (plan.reasons.length) {
    out.push('  why:');
    for (const r of plan.reasons) out.push(`    ${r}`);
  }
  return out;
}
