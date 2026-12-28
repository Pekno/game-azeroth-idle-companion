import { tr } from '../i18n/index.ts';
import type { Game } from '../sim/game.ts';
import { inQueue } from '../sim/queue.ts';
import { bgQueueLines } from './bg-model.ts';

/** A line of the queue eye's right-click menu. */
export interface QueueMenuEntry { act: 'leaveDj' | 'leaveBg' | 'cancel'; label: string }

/**
 * The lines of the queue eye's menu (issue #419): one « Quitter la file » per queue, then « Annuler ».
 * With both a dungeon and a battleground queued each line carries its queue's name; a queue in its `prop` phase keeps its line.
 */
export function queueMenuEntries(g: Game): QueueMenuEntry[] {
  const dj = inQueue(g) && g.queue ? g.queue : null;
  const bg = g.bgQueue ? bgQueueLines(g) : null;
  const both = !!dj && !!bg;
  const out: QueueMenuEntry[] = [];
  if (dj) out.push({ act: 'leaveDj', label: both ? tr`Quitter la file : ${dj.label}` : tr('Quitter la file') });
  if (bg) out.push({ act: 'leaveBg', label: both ? tr`Quitter la file : ${bg.pill}` : tr('Quitter la file') });
  out.push({ act: 'cancel', label: tr('Annuler') });
  return out;
}

/** The finder's tab a left click on the eye opens: the battlegrounds' when only one is queued, the dungeons' otherwise. */
export const finderTabFor = (g: Game): 'dj' | 'bg' => (g.bgQueue && !(inQueue(g) && g.queue) ? 'bg' : 'dj');
