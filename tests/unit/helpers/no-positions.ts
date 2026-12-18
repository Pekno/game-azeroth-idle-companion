import { dungeonById, type DungeonDef } from '../../../src/content/index.ts';
import type { Content } from '../../../src/content/types.ts';
import { Game } from '../../../src/sim/game.ts';
import type { SaveV4 } from '../../../src/save/schema.ts';
import { cloneContent, saveWith } from './content.ts';

/**
 * A world with no positions: the real content with every zone's `extent` taken away (the synthetic import dump has none either), and the transports and the flight network, whose docks and nodes are positions. The sim has one rule for a step
 * with no spot, which is every step here: it is played where the hero stands, for `pace.walkYards` (40 yards, 5.7 s on foot), and the way home is the road walked
 * out (docs/sim/outing.md, « The real walks »). A test that pins that rule, or the timing of a step by itself, plays in this content so that no real distance
 * moves the numbers; the real walks have their own file (real-walks.test.ts) and play in the balance climb and the e2e.
 */
function strip(): Content {
  const c = cloneContent();
  delete c.hero.startAt;
  delete c.hero.startAtClass;
  delete c.transports;
  delete c.flights;
  for (const z of c.zones) {
    delete z.extent;
    delete z.places;
    delete z.spawns;
    delete z.people;
    for (const m of z.mobs) delete m.at;
    for (const n of z.nodes) delete n.at;
    for (const q of z.quests) delete q.at;
  }
  return c;
}

export const NO_POSITIONS: Content = strip();

/** A game on `NO_POSITIONS`; with `save`, the default save with those fields over it. */
export const flatGame = (seed: number, save?: Partial<SaveV4>): Game => new Game({ seed, content: NO_POSITIONS, save: save ? { ...saveWith(), ...save } : undefined });

/** A clone of `NO_POSITIONS`, for a test that edits the content. */
export const cloneFlat = (): Content => structuredClone(NO_POSITIONS);

/** A dungeon of `NO_POSITIONS` by id. */
export const djFlat = (id: string): DungeonDef => dungeonById(NO_POSITIONS, id);
