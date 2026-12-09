import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { enderSpots, giverSpots } from '../../src/sim/zone/log.ts';
import { placeSpots, remotePlace } from '../../src/sim/zone/walk.ts';
import { WALK_KINDS } from '../../src/sim/zone.ts';

/* Quest trips (issue #298), step 1: the shared shapes. A place elsewhere is named by `remotePlace`, the hero's own zone's spots are as before. */

const zoneByName = (name: string) => CONTENT.zones.find((z) => z.name === name)!;
const questNamed = (zone: string, name: string) => zoneByName(zone).quests.find((q) => q.name === name)!;

describe('remotePlace', () => {
  it('names Loch Modan for the giver of « Stout to Kadrell », and gives no spot in Dun Morogh', () => {
    const g = game(1, { zone: 'zone:1' });
    expect(g.player.zone).toBe(zoneByName('Dun Morogh').id);
    const def = questNamed('Dun Morogh', 'Stout to Kadrell');
    expect(giverSpots(g, def)).toEqual([]);
    expect(remotePlace(g, def.at?.giver)).toMatchObject({ zone: zoneByName('Loch Modan').id });
    // Seen from Loch Modan, the same place is the hero's own.
    expect(placeSpots({ ...g, player: { ...g.player, zone: 'zone:38' } } as typeof g, def.at?.giver, 'zone:1').length).toBe(1);
  });

  it('gives a capital\'s map for « The New Horde »', () => {
    const g = game(1, { zone: zoneByName('Durotar').id });
    const def = questNamed('Durotar', 'The New Horde');
    expect(giverSpots(g, def)).toEqual([]);
    expect(remotePlace(g, def.at?.giver)).toMatchObject({ map: 1 });
  });

  it('gives a quest of the hero\'s zone its own spots, and no remote place', () => {
    const g = game(1, { zone: 'zone:12' });
    const def = questNamed('Elwynn Forest', 'The Fargodeep Mine');
    const spots = enderSpots(g, def);
    expect(spots.length + giverSpots(g, def).length).toBeGreaterThan(0);
    expect(remotePlace(g, def.at?.giver)).toBeNull();
  });

  it('adds the trip kind and the runtime state', () => {
    expect(WALK_KINDS).toContain('trip');
    const g = game(1);
    expect(g.zone.errand).toBeNull();
    expect(g.zone.tripped).toEqual([]);
  });
});
