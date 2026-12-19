import { CONTENT, game } from './content.ts';
import { Game } from '../../../src/sim/game.ts';
import { toSave } from '../../../src/save/migrate.ts';
import type { SaveV4 } from '../../../src/save/schema.ts';

/** The save of a level-10 Horde warrior at the Crossroads with ranks waiting, gold and « Apprendre automatiquement » on: a game built from it (and its journal) replays. */
export const trainerSave = (): SaveV4 => {
  const g = game(3, { race: 'orc', cls: 'Guerrier', zone: 'zone:17' } as never);
  g.player.level = 10;
  g.player.gold = 200_000;
  g.settings.autoTrain = true;
  return toSave(g.player);
};

/** A game of that save. */
export const trainerGame = (seed: number, save: SaveV4 = trainerSave()): Game => new Game({ seed, content: CONTENT, save });
