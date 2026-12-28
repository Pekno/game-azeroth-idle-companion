import { tr } from '../i18n/index.ts';
import type { QuestDef, QuestGoal } from '../content/types.ts';
import type { Game } from '../sim/game.ts';
import { questById } from '../sim/quests.ts';
import { takeBlock } from '../sim/quest-items.ts';
import { esc } from './kit.ts';
import { goalGot, goalLine, goalNeed, lineMet, zoneMob, type QuestPlan, type ZoneTask } from '../sim/zone.ts';

/*
 * What the quest windows say about a quest beyond its counted lines (v121): where an item line comes from (« sur Prowler, Young
 * Wolf »), and the chain a quest belongs to (« étape 3 sur 13 »: Classic's quests have titles, never numbers; the step counts
 * come from the quests' `prev`). Shared by the tracker, the quest log and the giver's frames.
 */

/** Names, at most `max` of them, then « … ». */
const some = (names: readonly string[], max = 3): string => (names.length > max ? `${names.slice(0, max).join(', ')}…` : names.join(', '));

/** Where a goal's thing is found, as « sur Prowler, Young Wolf » (loot), « dans Crate of Supplies » (gather); '' for the others. */
export function whereText(g: Game, goal: QuestGoal): string {
  const zd = g.zoneDef();
  const mobName = (id: string): string => zoneMob(zd, id)?.name ?? g.content.creatures[id.replace(/@.*$/, '')]?.name ?? id;
  if (goal.kind === 'loot') {
    const names = [...new Set([...goal.from].sort((a, b) => b.chance - a.chance).map((f) => mobName(f.mob)))];
    return names.length ? tr`sur ${some(names)}` : '';
  }
  if (goal.kind === 'gather') {
    const names = [...new Set(goal.from.map((f) => g.content.objects[f.object]?.name ?? f.object))];
    return names.length ? tr`dans ${some(names)}` : '';
  }
  return '';
}

interface Chains {
  next: Map<string, QuestDef[]>;
}

const chains = new WeakMap<object, Chains>();

function chainsOf(g: Game): Chains {
  let c = chains.get(g.content);
  if (c) return c;
  c = { next: new Map() };
  for (const z of g.content.zones) {
    for (const q of z.quests) for (const p of q.prev ?? []) c.next.set(p, [...(c.next.get(p) ?? []), q]);
  }
  chains.set(g.content, c);
  return c;
}

const fits = (g: Game, q: QuestDef): boolean => !q.side || q.side === g.hero.race.faction;

/** The quest's place in its chain: the step (1-based), the length, and the first quest's name; null for a quest on its own. */
export function chainOf(g: Game, def: QuestDef): { step: number; of: number; first: string } | null {
  const { next } = chainsOf(g);
  let back = 0;
  let first = def;
  const seen = new Set<string>([def.id ?? def.name]);
  for (;;) {
    const prev = first.prev?.map((id) => questById(g.content, id)).find((q): q is QuestDef => !!q && fits(g, q) && !seen.has(q.id ?? q.name));
    if (!prev) break;
    seen.add(prev.id ?? prev.name);
    first = prev;
    back++;
  }
  // The longest way on from here (a chain may fork: the longest branch is its length).
  const memo = new Map<string, number>();
  const ahead = (q: QuestDef, trail: Set<string>): number => {
    const id = q.id ?? q.name;
    const hit = memo.get(id);
    if (hit != null) return hit;
    let best = 0;
    for (const n of next.get(q.id ?? '') ?? []) {
      const nid = n.id ?? n.name;
      if (!fits(g, n) || trail.has(nid)) continue;
      trail.add(nid);
      best = Math.max(best, 1 + ahead(n, trail));
      trail.delete(nid);
    }
    memo.set(id, best);
    return best;
  };
  const fwd = ahead(def, new Set(seen));
  if (!back && !fwd) return null;
  return { step: back + 1, of: back + 1 + fwd, first: first.name };
}

/** « 1re étape sur 2 », « 3e étape sur 13 » (the offer frame). */
export function chainWords(c: { step: number; of: number }): string {
  return tr`${c.step === 1 ? '1re' : `${c.step}e`} étape sur ${c.of}`;
}

/** One objective line of a quest: its text with the count (« Tough Wolf Meat : 5/8 »), whether it is met, and where to find it (« sur Prowler, Young Wolf »). */
export interface QuestLine {
  text: string;
  met: boolean;
  where: string;
}

/**
 * The lines of a plan, as the tracker, the quest log and the giver's frames show them (sim zone.ts goalLine's words): from the
 * task in hand, else counted from the bag as if it were taken now (the offer), or all met (`full`: a quest done). A quest with
 * no goal has the one line, going to see the ender.
 */
export function planLines(g: Game, plan: QuestPlan, task: ZoneTask | null = null, full = false): QuestLine[] {
  if (!plan.goals.length) return [{ text: tr`Parler à ${plan.ender}`, met: full, where: '' }];
  const t: ZoneTask = task && task.plan === plan ? task : { plan, zone: g.player.zone, got: plan.goals.map(() => 0), tries: 0, turns: 0, ready: false };
  return plan.goals.map((goal, i): QuestLine => {
    const need = goalNeed(goal);
    const met = full || (goal.kind !== 'bring' && lineMet(g, t, i));
    const got = full ? need : goalGot(g, t, i);
    const n = plan.names[i];
    let text: string;
    switch (goal.kind) {
      case 'kill': case 'loot': case 'gather': text = `${n} : ${got}/${need}`; break;
      case 'use': text = tr`Utiliser : ${n} ${got}/${need}`; break;
      default: text = goalLine(g, t, i);
    }
    return { text, met, where: whereText(g, goal) };
  });
}

/** Why the offer on the giver's frame can't be accepted yet (the bag is full, the purse too thin), or null: no offer, or nothing in the way. */
export function offerBlock(g: Game): string | null {
  const z = g.zone;
  if (g.mode !== 'zone' || z.phase !== 'event' || z.event?.kind !== 'offer') return null;
  const plan = z.event.plan;
  return plan ? takeBlock(g, plan.def) : null;
}

/** The lines on the parchment (the quest log's detail, the offer frame): a lozenge each, « — where » dimmed, a met one greyed. */
export function linesHTML(lines: readonly QuestLine[]): string {
  return `<div class="qobj">${lines
    .map((l) => `<div class="qline${l.met ? ' full' : ''}">◆ ${esc(l.text)}${l.where ? ` <span class="qwhere">— ${esc(l.where)}</span>` : ''}</div>`)
    .join('')}</div>`;
}
