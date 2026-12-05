import type { Game } from '../sim/game.ts';
import { CONFIG } from '../sim/config.ts';
import { bgQueueBlock, guildCandidates } from '../sim/bg/queue.ts';
import { bracketOf } from '../sim/bg/roster.ts';
import { RULES } from '../sim/bg/rules.ts';
import { fmtT } from '../sim/text.ts';
import { placesOf } from '../sim/bg/map.ts';
import { matchView } from '../sim/bg/engine.ts';
import type { SimEvent } from '../sim/events.ts';
import type { PvpSide } from '../content/types.ts';
import type { MatchView } from '../sim/bg/types.ts';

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

const sideName = (s: PvpSide): string => (s === 'alliance' ? "L'Alliance" : 'La Horde');

/** The chat line of a battleground event (the system tone), or null when it says nothing (a death, a wave). */
export function bgChat(e: SimEvent, g: Game): string | null {
  const bgName = (id: string): string => g.content.pvp?.battlegrounds.find((b) => b.id === id)?.name ?? id;
  // The events are drained after the tick, when the match may be over: the names come from the content.
  const placeName = (bg: string, id: string): string => {
    const def = g.content.pvp?.battlegrounds.find((b) => b.id === bg);
    return (def ? placesOf(def) : []).find((p) => p.id === id)?.name ?? id;
  };
  switch (e.type) {
    case 'bgProposal':
      return e.auto ? `Proposition acceptée automatiquement : ${bgName(e.bg)}.` : null;
    case 'bgDeclined':
      return e.expired ? `Proposition expirée : tu as quitté la file d'${bgName(e.bg)}.` : null;
    case 'bgStart':
      return `La bataille pour ${bgName(e.bg)} commence dans ${Math.round(CONFIG.bg.prepMs / 60_000)} minutes.`;
    case 'bgGates':
      return `La bataille pour ${bgName(e.bg)} a commencé !`;
    case 'bgAssault': {
      const min = Math.round(CONFIG.bg.arathi.contestMs / 60_000);
      return `${sideName(e.side)} attaque ${placeName(e.bg, e.place)} ! Sans réaction, elle en prendra le contrôle dans ${min} minute${min > 1 ? 's' : ''}.`;
    }
    case 'bgTaken':
      return `${sideName(e.side)} a pris ${placeName(e.bg, e.place)} !`;
    case 'bgDefended':
      return `${sideName(e.side)} a défendu ${placeName(e.bg, e.place)} !`;
    case 'bgNear':
      return `${sideName(e.side)} est proche de la victoire !`;
    case 'bgEnd':
      if (e.quit) return `Tu as quitté le champ de bataille. Déserteur pendant ${Math.round(CONFIG.bg.deserterMs / 60_000)} min.`;
      return e.view.winner ? `${sideName(e.view.winner)} gagne !` : null;
    default:
      return null;
  }
}

/** The preparation's countdown lines: « … dans 1 minute. » once `prepLeft` crosses 60 s, « … dans 30 secondes. » at 30 s. `said` is the steps already written (2: the start's own line). */
export function bgPrepStep(g: Game, said: number): { said: number; line: string | null } {
  const m = g.match;
  if (!m || g.mode !== 'bg') return { said, line: null };
  const left = matchView(m).prepLeft;
  const name = m.def.name;
  if (left > 0 && left <= 30_000 && said > 0) return { said: 0, line: `La bataille pour ${name} commence dans 30 secondes.` };
  if (left > 0 && left <= 60_000 && said > 1) return { said: 1, line: `La bataille pour ${name} commence dans 1 minute.` };
  return { said, line: null };
}

/** The deserter's line at a load: a match left by a reload, with the wait still running. */
export const bgReloadLine = (g: Game): string | null =>
  g.player.bg.deserterMs > 0 && !g.match
    ? `Tu as quitté le champ de bataille : match perdu. Déserteur pendant ${fmtT(g.player.bg.deserterMs)}.`
    : null;

/** One side's score line: its resources and the bases it holds. */
export interface BgScoreLine {
  side: PvpSide;
  text: string;
}

/** The score lines of a match: the Alliance's then the Horde's, and during the preparation the gates' countdown (null once open). */
export function bgScoreLines(view: MatchView): { lines: BgScoreLine[]; prep: string | null } {
  const win = CONFIG.bg.arathi.win;
  const lines = (['alliance', 'horde'] as const).map((side): BgScoreLine => {
    const held = view.bases.filter((b) => b.holder === side).length;
    return { side, text: `Bases : ${held}  Ressources : ${view.score[side]}/${win}` };
  });
  return { lines, prep: view.open ? null : `Ouverture des portes dans ${fmtT(view.prepLeft)}` };
}

const placeNameOf = (view: MatchView, id: string): string => view.places.find((p) => p.id === id)?.name ?? id;

/** The tracker's order line: the standing order, or the hero's own choice when there is none. */
export function bgOrderLine(view: MatchView): string {
  const o = view.order;
  if (!o) {
    const me = view.players.find((p) => p.me);
    return `Aucun ordre : ${me?.name ?? 'ton héros'} choisit seul`;
  }
  return `Ordre : ${o.attack ? 'attaquer' : 'défendre'} ${placeNameOf(view, o.place)}`;
}

/** The tracker's hero line: where the hero is and what he is doing. */
export function bgHeroLine(view: MatchView): string {
  const me = view.players.find((p) => p.me);
  if (!me) return '';
  if (me.state === 'dead') return `Mort : résurrection dans ${fmtT(view.nextWave)}`;
  if (me.state === 'prep' || !view.open) return `Préparation : ouverture dans ${fmtT(view.prepLeft)}`;
  if (me.state === 'walk' && me.to) return `En route vers ${placeNameOf(view, me.to)}`;
  const here = view.players.filter((p) => p.place === me.place && (p.state === 'idle' || p.state === 'fight'));
  if (me.state === 'fight') {
    const mine = here.filter((p) => p.team === me.team).length;
    return `Combat à ${placeNameOf(view, me.place)} : ${mine} contre ${here.length - mine}`;
  }
  return `À ${placeNameOf(view, me.place)}`;
}

/** The tracker's block of a match: the title with the clock, the order and the hero's line. */
export function bgTrackerLines(view: MatchView, name: string): { title: string; order: string; hero: string } {
  return { title: `${name} · ${fmtT(view.time)}`, order: bgOrderLine(view), hero: bgHeroLine(view) };
}
