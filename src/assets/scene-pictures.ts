/*
 * The client's pictures that keep their pixels (a bitmap and a palette in client.json): what a scene canvas draws with
 * `uiCanvas`, `artCanvas` or `spellIconCanvas`. Every other picture of the UI is served from the native atlas and
 * client.json keeps only its size, slots and areas. Pure, no DOM: the game, the pixelizer and the checks share it.
 *
 * A new `uiCanvas`, `artCanvas` or `spellIconCanvas` caller must add the id it draws here, or the picture has no
 * bitmap to paint: the scene would be handed the atlas's twin, N times too big (a sized picture with no twin throws).
 */

/** The `ui` ids the scenes draw: the quest giver's « ! » and « ? » (render/events.ts), the dungeon map's skulls (render/dungeon-map.ts draws their twins and keeps the bitmaps for their size). */
const UI_IDS: readonly string[] = ['questAvailable', 'questComplete', 'mapSkull', 'mapSkullRed'];

/** The `art` ids the canvases draw: the cursor, the maps and their arrow, the achievement stars (render/ach-fx.ts). */
const ART_IDS: readonly string[] = ['cursor', 'mapArrow', 'achf:star', 'achf:glowStar'];

/** The `art` id prefix of each zone's map. */
const ART_PREFIXES: readonly string[] = ['zoneMap:'];

/** Whether the picture `id` of client.json's `section` keeps its pixels. */
export function keepsPixels(section: string, id: string): boolean {
  // Every spell icon (render/fx-director.ts draws any cast's) and every crest (render/inn-scene.ts paints a banner with them).
  if (section === 'spells' || section === 'crests') return true;
  if (section === 'ui') return UI_IDS.includes(id);
  if (section === 'art') return ART_IDS.includes(id) || ART_PREFIXES.some((p) => id.startsWith(p));
  return false;
}
