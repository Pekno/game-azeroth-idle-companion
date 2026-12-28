import { tr } from '../i18n/index.ts';
import { normalizeVersion } from '../version.ts';
import { GAME_VERSION } from './changelog.ts';

/*
 * The game's version as the build wrote it in (vite.config.ts `define`): the version (the top entry of ui/changelog.ts,
 * `X.Y.Z`, the git tag `vX.Y.Z`), the commit and the day it was built. The login shows it in the client's corner, the Game Menu
 * and the notes (ui/notes.ts) at their foot.
 */

export const GAME = {
  version: (typeof __GAME_VERSION__ === 'string' ? normalizeVersion(__GAME_VERSION__) : null) ?? GAME_VERSION,
  commit: typeof __GAME_COMMIT__ === 'string' ? __GAME_COMMIT__ : 'dev',
  built: typeof __GAME_BUILT__ === 'string' ? __GAME_BUILT__ : '',
} as const;

const MONTHS = [tr('janv.'), tr('févr.'), tr('mars'), tr('avr.'), tr('mai'), tr('juin'), tr('juil.'), tr('août'), tr('sept.'), tr('oct.'), tr('nov.'), tr('déc.')];

/** 'YYYY-MM-DD' as « 10 nov. 2026 »; '' for anything else. */
export function frenchDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return '';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** « v0.177.0 (79238c2) · 10 nov. 2026 », the line the client shows in its corner. */
export function versionLine(): string {
  const day = frenchDate(GAME.built);
  return `v${GAME.version} (${GAME.commit})${day ? ` · ${day}` : ''}`;
}
