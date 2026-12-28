import { percent, tr } from '../i18n/index.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { goalLines, type GoalLines } from '../sim/zone/goal.ts';
import type { OutingGoal } from '../sim/zone/types.ts';
import { thousands } from '../sim/text.ts';

/*
 * The goal window's model (#481, step 11; pure, no DOM): what each of the four rows says, which are greyed and why, the boxes under them and
 * the buttons by context. `goalDraft` is what the window holds until « Partir » / « D'accord » sends it; `goalModel` reads the sim
 * (`goalLines`) and never writes it. `ui/goal.ts` draws it.
 */

/** Where the window was opened from: « Repartir » in the Town (the outing has not started) or the outing bar (under way). */
export type GoalContext = 'town' | 'bar';

export const GOAL_NAMES = { quests: tr('Quêtes'), hunt: tr('Chasser'), gather: tr('Récolter'), track: tr('Traquer') } as const;

/** The counts « Récolter » offers. */
export const GATHER_COUNTS = [5, 10, 20, 40] as const;

/** What the window holds: the picked row and each row's picker. `hunt` is the index into `GoalLines.hunt` ('0' is « le meilleur »). */
export interface GoalDraft {
  kind: OutingGoal['kind'];
  hunt: number;
  gather: string | null;
  count: number;
  track: string | null;
}

export interface GoalRow {
  kind: OutingGoal['kind'];
  name: string;
  /** The row's own line, written out (no tooltip carries a fact). */
  line: string;
  /** Greyed: the line says why. */
  off: boolean;
  /** The picker's options (value → label), empty for « Quêtes ». */
  options: Array<{ value: string; label: string }>;
  value: string;
  /** « Récolter » only: the count's options. */
  counts?: Array<{ value: string; label: string }>;
  count?: string;
  /** A second line under the row (the best camp's detail). */
  sub?: string;
}

export interface GoalBox {
  act: 'hearthFull' | 'hearthOut' | 'wornOff';
  label: string;
  on: boolean;
  /** Greyed, with its reason. */
  off?: string;
  /** The wear box's threshold options. */
  options?: Array<{ value: string; label: string }>;
  value?: string;
}

export interface GoalModel {
  title: string;
  rows: GoalRow[];
  boxes: GoalBox[];
  buttons: { ok: string; cancel: string };
  /** Said in the window when the change takes effect later. */
  note: string | null;
  /** The goal the draft sends, or null when the picked row cannot be sent. */
  send: OutingGoal | null;
}

/** The draft of a goal the hero has now (a picker that does not hold it starts on its first option). */
export function goalDraft(g: Game, lines: GoalLines = goalLines(g)): GoalDraft {
  const goal = g.player.outingGoal;
  let hunt = 0;
  if (goal.kind === 'hunt' && goal.target) {
    const i = lines.hunt.findIndex((r, k) => k > 0 && r.target === goal.target && (!goal.at || (r.at?.[0] === goal.at[0] && r.at?.[1] === goal.at[1])));
    if (i > 0) hunt = i;
  }
  const gather = goal.kind === 'gather' && goal.target ? goal.target : (lines.gather[0]?.target ?? null);
  const track = goal.kind === 'track' && goal.target ? goal.target : (lines.track.find((t) => t.up)?.target ?? lines.track[0]?.target ?? null);
  return { kind: goal.kind, hunt, gather, count: goal.kind === 'gather' && goal.count ? goal.count : CONFIG.zone.route.gatherCount, track };
}

const minutes = (n: number): string => tr`≈ ${n} min`;
const ago = (min: number): string => (min < 1 ? tr('vu à l’instant') : tr`vu il y a ${min} min`);

/** The window's rows, boxes and buttons for a draft. */
export function goalModel(g: Game, d: GoalDraft, ctx: GoalContext, lines: GoalLines = goalLines(g)): GoalModel {
  const p = g.player;
  const R = CONFIG.zone.route;
  const rows: GoalRow[] = [];

  const q = lines.quests;
  const nothing = q.todo + q.handin === 0;
  rows.push({
    kind: 'quests', name: GOAL_NAMES.quests, off: false, options: [], value: '',
    line: nothing ? tr('rien à faire au journal : la chasse du meilleur camp') : tr`${q.todo} à faire · ${q.handin} à rendre${q.min > 0 ? `  ${minutes(q.min)}` : ''}`,
  });

  const best = lines.hunt[0];
  const pick = lines.hunt[Math.min(d.hunt, Math.max(0, lines.hunt.length - 1))];
  rows.push({
    kind: 'hunt', name: GOAL_NAMES.hunt, off: !best,
    options: lines.hunt.map((r, i) => ({ value: String(i), label: i === 0 ? tr('le meilleur') : tr`${r.label} · ≈ ${thousands(r.xpH)} XP/h` })),
    value: String(Math.min(d.hunt, Math.max(0, lines.hunt.length - 1))),
    line: best ? tr`≈ ${thousands(pick!.xpH)} XP/h` : tr('aucun camp connu dans la zone'),
    sub: best && d.hunt === 0 ? tr`${best.label} · ≈ ${thousands(best.xpH)} XP/h` : undefined,
  });

  const gp = lines.gather.find((x) => x.target === d.gather) ?? lines.gather[0];
  rows.push({
    kind: 'gather', name: GOAL_NAMES.gather, off: !gp,
    options: lines.gather.map((x) => ({ value: x.target, label: x.name })),
    value: gp?.target ?? '',
    counts: GATHER_COUNTS.map((n) => ({ value: String(n), label: `×${n}` })),
    count: String(d.count),
    line: gp ? minutes(gp.min) : tr('aucune matière pour tes métiers'),
  });

  const tp = lines.track.find((x) => x.target === d.track) ?? lines.track[0];
  rows.push({
    kind: 'track', name: GOAL_NAMES.track, off: !tp,
    options: lines.track.map((x) => ({ value: x.target, label: x.name })),
    value: tp?.target ?? '',
    line: tp ? `${ago(tp.seenMin)}${tp.up ? '' : tr(' · pas encore revenu')}` : `— ${lines.trackNone ?? tr('aucun rare vu dans la zone')} —`,
  });

  const wornOpts = R.wornOptions.filter((v) => v > 0).map((v) => ({ value: String(v), label: `${Math.round(v * 100)}${percent()}` }));
  const boxes: GoalBox[] = [
    { act: 'hearthFull', label: tr('sacs pleins'), on: p.hearthWhenFull },
    { act: 'hearthOut', label: tr('provisions épuisées'), on: p.hearthWhenOut },
    {
      act: 'wornOff', label: tr('équipement <'), on: p.wornBelow > 0,
      off: p.autoRepair ? undefined : tr('Active « Réparer automatiquement » : sans lui, le forgeron ne répare pas'),
      options: wornOpts, value: String(p.wornBelow > 0 ? p.wornBelow : R.wornBelow),
    },
  ];

  const row = rows.find((r) => r.kind === d.kind)!;
  let send: OutingGoal | null = null;
  if (!row.off || d.kind === 'quests') {
    if (d.kind === 'quests') send = { kind: 'quests' };
    else if (d.kind === 'hunt') send = pick && pick.target && d.hunt > 0 ? { kind: 'hunt', target: pick.target, ...(pick.at ? { at: pick.at } : {}) } : { kind: 'hunt' };
    else if (d.kind === 'gather') send = gp ? { kind: 'gather', target: gp.target, count: d.count } : null;
    else send = tp ? { kind: 'track', target: tp.target } : null;
  }
  return {
    title: tr('Objectif de la sortie'),
    rows, boxes,
    buttons: ctx === 'town' ? { ok: tr('Partir'), cancel: tr('Annuler') } : { ok: tr('D’accord'), cancel: tr('Annuler') },
    note: ctx === 'bar' ? tr('Effet à la prochaine étape') : null,
    send,
  };
}
