import { loadContent } from './lib/content.ts';
import { REACHES, placeCensus, type PlaceKind } from '../src/sim/zone/places.ts';

/*
 * Where the steps of every quest of the world stand against the zone that lists the quest (issue #339, step 1): `node tools/quest-places.ts [alliance|horde]`.
 * One table a side: the steps by kind and by reach (`placeCensus`, src/sim/zone/places.ts). Read-only; the numbers are in docs/sim/outing.md.
 */

const KINDS: PlaceKind[] = ['giver', 'giver-object', 'giver-drop', 'giver-escort', 'kill', 'drop', 'object', 'use', 'explore', 'escort', 'bring', 'standing', 'ender'];
const sides = process.argv[2] ? [process.argv[2] as 'alliance' | 'horde'] : (['alliance', 'horde'] as const);
const content = loadContent();
for (const side of sides) {
  const { quests, away, unplaced, byKind } = placeCensus(content, side);
  console.log(`\n${side}: ${quests} quests, ${away} with a step outside their listed zone, ${unplaced} with a step the dump gives no place for`);
  console.log(['kind', ...REACHES, 'total'].join(' | '));
  for (const kind of KINDS) {
    const row = byKind[kind] ?? {};
    const n = REACHES.map((r) => row[r] ?? 0);
    console.log([kind, ...n, n.reduce((a, b) => a + b, 0)].join(' | '));
  }
}
