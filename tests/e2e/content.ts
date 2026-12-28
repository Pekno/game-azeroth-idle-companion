import { readFileSync } from 'node:fs';
import { assertContent, BASE, buildContent, type Content } from '../../src/content/index.ts';
import { localizeWorld, type NamesFile } from '../../src/content/names.ts';
import { trLine } from '../../src/i18n/index.ts';
import { loadWalkGrids, loadWorld } from '../../tools/lib/content.ts';

/** The content the page plays: French, the game's default language. (The unit tests' CONTENT, unit/helpers/content.ts, is the world as it is, in Classic's English.) */
export const CONTENT: Content = assertContent(buildContent(BASE, localizeWorld(loadWorld(), JSON.parse(readFileSync('src/content/names/fr.json', 'utf8')) as NamesFile, trLine), loadWalkGrids()));
