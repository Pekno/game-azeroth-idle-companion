import type { Content } from '../content/types.ts';
import type { Game } from './game.ts';
import { heroKeyOf } from './road.ts';
import { rareGen, watchRares } from './rares.ts';
import { fitScore } from './items.ts';
import { broken } from './scale.ts';
import { SLOTS, type Item, type Role } from './types.ts';
import { poor } from './zone.ts';

/*
 * The answer of zone.ts autoTravel's question, « which zone suits me? », remembered while nothing it reads can change it (issue #307).
 * The question is asked on every tick the hero waits on the road, and it walks the quest lists of every zone of the world: the
 * balance climb spent half its time there. It reads, and the key below holds:
 * - poor() as a bit (broken gear and the purse), and the zone, level, gold and gear score (suggestZone, underGeared, takeBlock's gold);
 * - the quests: done (its length, as quests.ts doneSet assumes: the list only grows), given up and when, put off, the counts
 *   of the ones taken (questGot, skullBlock's questHunt), the player's own choices (questChoice) and the quests the log holds (questWanted);
 * - the standings, as one bit per distinct {faction, min} a quest asks (repOpen), not the points, which decay every tick;
 * - the bag (takeBlock's room and itemCount, Unique limits, questHunt's loot lines) and the worn bags (bagRoom, heldCount);
 * - the hero's key (road.ts heroKeyOf: level, role, spells, bar, posture, gear, totems, pet), what foeCost prices a fight by;
 * - the group's `forQuest` entries (groupedFor);
 * - the rares' returns: a generation bumped by every kill (rares.ts rareGen), and `until`, the earliest return of a rare the
 *   answer read as down (a rare coming back changes the monsters a quest hunts).
 * Nothing else is a function of the game time. The mode 'check' asks again at every hit and throws on a different answer.
 */

export type TravelMemoMode = 'on' | 'off' | 'check';
let mode: TravelMemoMode = 'on';
/** Answers kept since the mode was last set (the test reads that the memo was used). */
let hits = 0;
export const travelMemoHits = (): number => hits;
export const setTravelMemo = (m: TravelMemoMode): void => void ((mode = m), (hits = 0));

const memos = new WeakMap<Game, { key: string; until: number; to: string | null }>();

/** Every distinct standing the world's quests ask, once per content. */
const standings = new WeakMap<Content, Array<{ faction: string; min: number }>>();
function standingsOf(content: Content): Array<{ faction: string; min: number }> {
  let s = standings.get(content);
  if (s) return s;
  const seen = new Set<string>();
  s = [];
  for (const z of content.zones) {
    for (const q of z.quests) {
      const r = q.minRep;
      if (!r || seen.has(`${r.faction}:${r.min}`)) continue;
      seen.add(`${r.faction}:${r.min}`);
      s.push({ faction: r.faction, min: r.min });
    }
  }
  standings.set(content, s);
  return s;
}

/** A worn item's fit score for a class, role and level, kept on the item (its stats never change in place: only its wear does, which `broken` reads). */
const fits = new WeakMap<Item, { role: Role; level: number; v: number }>();

/** `Game.gearScore()` (the same sum, the same rounding), with each item's fit score kept: the key is built on every tick of a wait. */
function gearScoreKept(g: Game): number {
  const p = g.player;
  let sum = 0;
  for (const k of SLOTS) {
    const it = p.equipment[k];
    if (!it || broken(it)) continue;
    let f = fits.get(it);
    if (!f || f.role !== p.role || f.level !== p.level) fits.set(it, (f = { role: p.role, level: p.level, v: fitScore(it, g.content, p.cls, p.role, p.level) }));
    sum += f.v;
  }
  return sum;
}

function itemsKey(list: ReadonlyArray<{ id?: string; name: string; count?: number } | null | undefined>): string {
  let s = '';
  for (const it of list) s += it ? `${it.id ?? it.name}x${it.count ?? 1},` : '-,';
  return s;
}

function travelKey(g: Game): string {
  const p = g.player;
  let rep = '';
  for (const s of standingsOf(g.content)) rep += (p.reputations[s.faction] ?? 0) >= s.min ? '1' : '0';
  let forQuest = '';
  for (const m of g.group) forQuest += `${m.forQuest ?? ''},`;
  let gaveAt = '';
  for (const id in p.questsGaveAt) gaveAt += `${id}:${p.questsGaveAt[id]},`;
  let got = '';
  for (const id in p.questGot) got += `${id}:${p.questGot[id].join('.')},`;
  // The player's own say on the quests and the quests the log holds (questWanted reads both).
  let choice = '';
  for (const id in p.questChoice) choice += `${id}:${p.questChoice[id]},`;
  let held = '';
  for (const t of g.zone.log) held += `${t.plan.quest},`;
  return [
    poor(g) ? 1 : 0, p.zone, p.level, p.gold, gearScoreKept(g), p.questsDone.length, p.questsGiven.join(), p.questsLater.join(),
    gaveAt, got, choice, held, rep, itemsKey(p.bag), itemsKey(p.bags), forQuest, rareGen(p), heroKeyOf(g),
  ].join('|');
}

/** `ask`'s answer, kept while the key holds and no rare it read comes back; `ask` must change nothing in the game. */
export function memoTravel(g: Game, ask: () => string | null): string | null {
  if (mode === 'off') return ask();
  const key = travelKey(g);
  const m = memos.get(g);
  if (m && m.key === key && g.time < m.until) {
    hits++;
    if (mode === 'check') {
      const now = ask();
      if (now !== m.to) throw new Error(`travel memo: kept ${m.to} but asking again gives ${now} (t=${g.time}, key ${key})`);
    }
    return m.to;
  }
  const { value, until } = watchRares(ask);
  memos.set(g, { key, until, to: value });
  return value;
}
