import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { heroMapZone, zoneFlights } from '../../src/ui/map-marks.ts';
import type { App } from '../../src/ui/types.ts';

/* Issue #410: the minimap's click, M and the micro-button open the map on the hero's zone; a dungeon or a zone with no picture opens the world. */

describe('the zone the map window opens on', () => {
  it('is the hero\'s zone in Elwynn', () => {
    const g = game(3);
    g.player.zone = 'zone:12';
    expect(heroMapZone({ game: g } as unknown as App)).toBe('zone:12');
  });

  it('is the zone for every zone with a picture, whose marks layer does not throw', () => {
    const g = game(3);
    const app = { game: g } as unknown as App;
    let n = 0;
    for (const z of CONTENT.zones) {
      if (!z.map) continue;
      g.player.zone = z.id;
      expect(heroMapZone(app)).toBe(z.id);
      if (!z.extent) expect(zoneFlights(app, g.zoneDef())).toEqual([]);
      n++;
    }
    expect(n).toBeGreaterThan(0);
  });

  it('is null in a dungeon and in a zone with no picture', () => {
    const g = game(3);
    const dungeon = { game: { mode: 'dungeon', zoneDef: () => g.zoneDef(), player: g.player } } as unknown as App;
    expect(heroMapZone(dungeon)).toBeNull();
    const bare = { game: { mode: 'zone', zoneDef: () => ({ ...g.zoneDef(), map: undefined }), player: g.player } } as unknown as App;
    expect(heroMapZone(bare)).toBeNull();
  });
});
