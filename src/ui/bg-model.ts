import type { Game } from '../sim/game.ts';
import { CONFIG } from '../sim/config.ts';
import { bgQueueBlock, guildCandidates } from '../sim/bg/queue.ts';
import { bracketOf } from '../sim/bg/roster.ts';
import { RULES } from '../sim/bg/rules.ts';
import { fmtT } from '../sim/text.ts';

/*
 * The texts of the battlegrounds' windows, as pure functions of the game (no DOM), so each has a unit test (tests/unit/bg-ui.test.ts).
 */

/** A row of the finder's « Champs de bataille » tab. */
export interface BgRow {
  id: string;
  name: string;
  /** « niv. 20-60 ». */
  levels: string;
  /** « 15 contre 15 ». */
  teams: string;
  /** « tranche 20-29 · attente 1 à 5 min »: the dimmed line under it. */
  sub: string;
}

const minutes = (ms: number): number => Math.round(ms / 60_000);

/** « 1 à 5 min »: the queue's wait, from the config. */
export const bgWaitText = (): string => {
  const [lo, hi] = CONFIG.bg.queue.waitMs;
  return `${minutes(lo)} à ${minutes(hi)} min`;
};

/** « 20-29 »: the bracket the hero plays in. */
export const bgBracketRange = (g: Game): string => {
  const [lo, hi] = CONFIG.bg.brackets[bracketOf(g.player.level)]!;
  return lo === hi ? `${lo}` : `${lo}-${hi}`;
};

/** The battlegrounds the game plays (the world's that have rules). */
export function bgRows(g: Game): BgRow[] {
  return (g.content.pvp?.battlegrounds ?? [])
    .filter((b) => RULES[b.id])
    .map((b) => ({
      id: b.id,
      name: b.name,
      levels: `niv. ${b.minLevel}-${b.maxLevel}`,
      teams: `${b.maxPlayers} contre ${b.maxPlayers}`,
      sub: `tranche ${bgBracketRange(g)} · attente ${bgWaitText()}`,
    }));
}

/** « Ta tranche : niveaux 20-29 ». */
export const bgBracketText = (g: Game): string => `Ta tranche : niveaux ${bgBracketRange(g)}`;

/** The guild members who will come along (free, in the hero's bracket, at most the team less the hero), or '' with no guild. */
export function bgGuildText(g: Game): string {
  const guild = g.player.guild;
  if (!guild.founded) return '';
  const max = Math.max(0, ...(g.content.pvp?.battlegrounds ?? []).filter((b) => RULES[b.id]).map((b) => b.maxPlayers - 1));
  const n = Math.min(guildCandidates(g).length, max);
  if (n === 0) return `Aucun membre de « ${guild.name} » en ligne dans ta tranche.`;
  return `${n} membre${n > 1 ? 's' : ''} de « ${guild.name} » en ligne dans ta tranche ${n > 1 ? 'viendront' : 'viendra'} avec toi.`;
}

/** The finder's button for `bg`: its label, and whether it is greyed. */
export function bgButton(g: Game, bg: string): { label: string; disabled: boolean } {
  const block = bgQueueBlock(g, bg);
  const def = g.content.pvp?.battlegrounds.find((b) => b.id === bg);
  if (g.bgQueue?.bg === bg) return { label: 'Quitter la file', disabled: false };
  if (block === 'level') return { label: `Niveau ${def!.minLevel} requis`, disabled: true };
  if (block === 'deserter') return { label: `Déserteur : ${fmtT(g.player.bg.deserterMs)}`, disabled: true };
  if (block) return { label: 'Rejoindre la file', disabled: true };
  return { label: 'Rejoindre la file', disabled: false };
}

/** The queue popover's block and the pill's text for the battleground queue, or null with none. */
export function bgQueueLines(g: Game): { pill: string; title: string; status: string } | null {
  const q = g.bgQueue;
  if (!q) return null;
  const def = g.content.pvp?.battlegrounds.find((b) => b.id === q.bg);
  const name = def?.name ?? q.bg;
  return {
    pill: name,
    title: `${name} · tranche ${bgBracketRange(g)}`,
    status: q.phase === 'prop' ? 'Proposition en cours…' : `En file · attente ${bgWaitText()}`,
  };
}

/** The title of the battleground's ready dialog, two lines. */
export const bgProposalTitle = (name: string): string => `Ton champ de bataille est prêt !<br>${name}`;
