import { DOLL_SLOTS } from '../sim/types.ts';

/*
 * The areas each of the client's frames must have, by picture id: where the UI lays something on it (a title, a
 * close button, a list and its scroll bar's well, a slot…), at the frame's own pixels. Gathered from the windows that
 * use them (ui/character.ts, guild.ts, finder.ts, loot-window.ts, giver.ts, worldmap.ts, overlays.ts, windows.ts,
 * hud.ts, quests.ts, town.ts, menubar.ts, skin.ts). Pure data: the asset tests check client.json against it.
 */

/**
 * The cells a bag can have (the client's container frames, `ui-bag-<rows>x4[+2].png`: four to the row, the « +2 » ones with two
 * more in the top row), and the id of the frame of that size. The backpack's own is `bagFrame`.
 */
export const BAG_SIZES: readonly number[] = [4, 6, 8, 10, 12, 14, 16, 18, 20];
export const bagFrameId = (slots: number): string => `bag${slots}Frame`;

const BUTTONS = ['button1', 'button2', 'button3'] as const;
const UNIT = ['portrait', 'name', 'hp', 'mana'] as const;
const TARGET = ['portrait', 'name', 'hp', 'level'] as const;

export const FRAME_AREAS: Readonly<Record<string, readonly string[]>> = {
  // The windows (ui/frame.ts frameArt).
  charFrame: ['portrait', 'title', 'close', 'level', 'model', 'stats', ...DOLL_SLOTS],
  guildFrame: ['portrait', 'title', 'close', 'head', 'cols', 'list', 'listBar', 'pane', 'paneBar', 'info', 'foot'],
  lfgFrame: ['portrait', 'title', 'close', 'head', 'list', 'listBar', 'strip', 'button2', 'button3'],
  lootFrame: ['portrait', 'title', 'close', 'row1', 'row2', 'row3', 'row4', 'nav'],
  questFrame: ['portrait', 'title', 'close', 'detail', 'detailBar', ...BUTTONS],
  questLog: ['portrait', 'title', 'close', 'tab', 'count', 'list', 'listBar', 'detail', 'detailBar', ...BUTTONS],
  mapFrame: ['title', 'close', 'band', 'map'],
  spellBookFrame: ['portrait', 'title', 'close', 'tabs', 'page', 'rotation', ...Array.from({ length: 12 }, (_, i) => `slot${i + 1}`)],
  talentFrame: ['portrait', 'title', 'close', 'tree', 'points', 'buttons'],
  castingBar: ['fill'],
  scoreFrame: ['title', 'close', 'head', 'body'],
  merchantFrame: ['portrait', 'title', 'close', 'head', 'body', 'foot', 'plate', 'money'],
  tradeFrame: ['portrait', 'title', 'close', 'head', 'list', 'listBar', 'detail', 'reagents', 'button1', 'button2', 'button3', 'button4'],
  bagFrame: ['title', 'close', ...Array.from({ length: 16 }, (_, i) => `slot${i + 1}`), 'money'],
  // The bags' own windows, one frame per size: the ring where the bag's icon goes, the cells in reading order (the « +2 » ones' two extra cells open the top row, on its right).
  ...Object.fromEntries(BAG_SIZES.map((n) => [bagFrameId(n), ['portrait', 'title', 'close', ...Array.from({ length: n }, (_, i) => `slot${i + 1}`)]])),
  // The glue screens (login and character select): the account frame's two edit wells, the progress frame's status lines and
  // loading bar, the character list's panel (where its rows sit).
  loginFrame: ['user', 'pass'],
  loginProgress: ['text', 'bar'],
  infoPanel: ['inner', 'bar'],
  // The unit frames (ui/hud.ts): the hero's, the party's, the hunter's pet's, the target's by rank (no mana bar on the plain one).
  playerFrame: UNIT,
  partyFrame: UNIT,
  petFrame: ['portrait', 'name', 'hp'],
  targetFrame: TARGET,
  targetFrameElite: TARGET,
  targetFrameRareElite: TARGET,
  // The main menu bar (ui/menubar.ts).
  actionBar: [...Array.from({ length: 12 }, (_, i) => `slot${i + 1}`), 'pageUp', 'pageDown', 'page'],
  xpBar: ['fill'],
  'micro:wChar': ['portrait'],
  // The bag strip: the four bag wells and the backpack's.
  bagStrip: ['slot1', 'slot2', 'slot3', 'slot4', 'pack'],
  // The backdrops (ui/skin.ts): where the background starts inside the border.
  tooltipBorder: ['inner'],
  dialogBorder: ['inner'],
  dialogGoldBorder: ['inner'],
  achWood: ['inner'],
  glueTooltip: ['inner'],
};
