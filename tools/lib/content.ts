import { readFileSync } from 'node:fs';
import { assertContent, BASE, buildContent, type Content } from '../../src/content/index.ts';

/*
 * The game's committed data, read from disk for the tools (Node): the world (src/content/world.json, the CMaNGOS
 * import) and the client's pictures (src/assets/client.json, the pixelizer's output). The browser fetches the same
 * files (src/main.ts).
 */

const read = (rel: string): unknown => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));

/** src/content/world.json, unchecked. */
export const loadWorld = (): unknown => read('../../src/content/world.json');

/** src/assets/client.json, unchecked. */
export const loadClient = (): unknown => read('../../src/assets/client.json');

/** The base and the world, validated: what the game plays. */
export const loadContent = (): Content => assertContent(buildContent(BASE, loadWorld()));
