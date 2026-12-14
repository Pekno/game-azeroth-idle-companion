import { describe, expect, it } from 'vitest';
import { CLIENT, CONTENT, game } from './helpers/content.ts';
import { zoneById } from '../../src/content/index.ts';
import { sideNodes } from '../../src/sim/flights.ts';
import { sideOf } from '../../src/sim/zone/walk.ts';
import { TAXI_KNOWN, TAXI_UNKNOWN, zoneFlights } from '../../src/ui/map-marks.ts';
import { DEFAULT_UI } from '../../tools/lib/ui-spec.ts';
import type { App } from '../../src/ui/types.ts';

/*
 * Issue #371: the world map marks a zone's flight masters with the client's own taxi-node icons, the white dot for a master the hero has learned and the gray one for one he has not
 * (the winged boot, `townFlight`, stays the mark of the flight master as a service).
 */

const ELWYNN = 'zone:12';

describe('the flight masters on the world map', () => {
  it('draw a learned master with the white taxi icon and an unknown one with the gray', () => {
    const g = game(3);
    const app = { game: g } as unknown as App;
    const zd = zoneById(CONTENT, ELWYNN)!;
    const nodes = sideNodes(CONTENT, sideOf(g), zd.extent!.map);
    expect(nodes.length).toBeGreaterThan(0);
    g.player.taxi = [];
    const none = zoneFlights(app, zd);
    expect(none.length).toBeGreaterThan(0);
    for (const m of none) {
      expect(m.known).toBe(false);
      expect(m.ic).toBe(TAXI_UNKNOWN);
    }
    g.player.taxi = [none[0].id];
    const some = zoneFlights(app, zd);
    expect(some.find((m) => m.id === none[0].id)!.ic).toBe(TAXI_KNOWN);
    for (const m of some) expect(m.ic).toBe(m.known ? TAXI_KNOWN : TAXI_UNKNOWN);
  });

  it('take both icons from the client’s own taxi textures, and the client holds them', () => {
    expect(TAXI_KNOWN).not.toBe(TAXI_UNKNOWN);
    const ui = DEFAULT_UI.ui;
    expect(ui[TAXI_KNOWN].file).toBe('taxiframe/ui-taxi-icon-white.png');
    expect(ui[TAXI_UNKNOWN].file).toBe('taxiframe/ui-taxi-icon-gray.png');
    const client = CLIENT as { ui: Record<string, unknown> };
    expect(client.ui[TAXI_KNOWN]).toBeTruthy();
    expect(client.ui[TAXI_UNKNOWN]).toBeTruthy();
    expect(client.ui.townFlight).toBeTruthy();
  });
});
