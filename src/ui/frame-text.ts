import { percent, tr } from '../i18n/index.ts';
import { thousands } from '../sim/text.ts';

/* The life text of the frames (pure, so a test reads it): « Esprit » is a priest fallen with Spirit of Redemption. */

/** The player frame's life text: « Fantôme », « Esprit », « Mort », or the points. */
export const playerHpText = (ghost: boolean, spirit: boolean, down: boolean, points: number, max: number): string => (ghost ? tr('Fantôme') : spirit ? tr('Esprit') : down ? tr('Mort') : `${thousands(points)} / ${thousands(max)}`);

/** A raid cell's life text: « Parti », « Esprit », « Mort », or the percent. */
export const raidCellText = (gone: boolean, spirit: boolean, down: boolean, hp: number): string => (gone ? tr('Parti') : spirit ? tr('Esprit') : down ? tr('Mort') : `${Math.round(hp)}${percent()}`);
