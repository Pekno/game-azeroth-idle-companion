import type { Content, QuestDef } from '../../../src/content/types.ts';
import type { SaveV4 } from '../../../src/save/schema.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { autopilot, type PilotOptions } from '../../../src/sim/headless.ts';
import { questById } from '../../../src/sim/quests.ts';
import type { ClassId } from '../../../src/sim/types.ts';
import { planQuest, type OutingNode, type QuestPlan } from '../../../src/sim/zone.ts';
import { dollOf } from './gear.ts';
import { trainedSave } from './content.ts';
import { onlyQuest } from './quests.ts';

/*
 * A real quest of the world played on a track of its own (v121): the hero is made for it (its zone, a level, a doll), everything it
 * asks to be open is marked done, its giver and its objective are the steps 1 and 2 of a track, and the game runs with the pilot
 * until the quest is done (or the time is up). The giver comes twice (steps 1 and 3: the quest log hands a quest in at the next giver, 2026-12-06), the zone's
 * other quests are skipped (`onlyQuest`). What happened is recorded: the events, the fights, the chat.
 */

export interface Played {
  g: Game;
  plan: QuestPlan;
  def: QuestDef;
  /** The kinds of the events the road played, in order, each once as it began. */
  events: string[];
  /** Each fight begun: the quest goal kind it was for (null: an ordinary fight), its goal index, the monster, how many. */
  fights: Array<{ obj: string | null; line: number; mob: string; mobs: number }>;
  chat: string[];
  /** The quest's id was in `questsDone` at the end. */
  done: boolean;
}

/** Every prerequisite of a quest (and theirs), marked done on the hero. */
export function doneBeforeChain(g: Game, def: QuestDef): void {
  const done = new Set<number>(g.player.questsDone);
  const before = (q: QuestDef): void => {
    for (const id of [...(q.prev ?? []), ...(q.prevOne?.slice(0, 1) ?? [])]) {
      const e = Number(id.slice(6));
      if (done.has(e)) continue;
      done.add(e);
      const p = questById(g.content, id);
      if (p) before(p);
    }
  };
  before(def);
  g.player.questsDone = [...done].sort((a, b) => a - b);
}

export interface PlayOptions {
  race?: string;
  cls?: ClassId;
  level?: number;
  over?: Partial<SaveV4>;
  pilot?: PilotOptions;
  /** Game ms allowed. */
  max?: number;
  /** Called with the game once built and the track laid, before it runs. */
  before?: (g: Game, plan: QuestPlan) => void;
  seed?: number;
  /** Stops the run when true (default: the quest is done). */
  until?: (g: Game) => boolean;
}

/** A quest by its entry in a zone, played. */
export function playQuest(content: Content, zone: string, entry: number, o: PlayOptions = {}): Played {
  const def = content.zones.find((z) => z.id === zone)!.quests.find((q) => q.id === `quest:${entry}`);
  if (!def) throw new Error(`no quest ${entry} in ${zone}`);
  const level = o.level ?? 10;
  const cls = o.cls ?? 'Guerrier';
  const save = { ...trainedSave(content, { name: 'Testeur', race: o.race ?? 'humain', cls }), zone, level, equipment: dollOf(content, cls, level, 'blue'), ...o.over };
  // (The helper's hero is no new hero: it stands at the zone's inn, not at its race's starting spot, so a quest of any zone starts from the same place, #285, 2026-12-08.)
  if (!('startBind' in (o.over ?? {}))) save.startBind = null;
  const g = new Game({ seed: o.seed ?? 5, content, save });
  g.settings.invitePolicy = 'none';
  doneBeforeChain(g, def);
  onlyQuest(g, def);
  const plan = planQuest(g, def);
  const fights = (n: number): OutingNode[] => Array.from({ length: n }, () => ({ kind: 'fight' }));
  Object.assign(g.zone, { track: [{ kind: 'fight' }, { kind: 'quest', plan }, { kind: 'objective', plan }, { kind: 'quest', plan }, ...fights(6)], outing: 0, task: null, phase: 'wait', t: 0, event: null });
  o.before?.(g, plan);
  const out: Played = { g, plan, def, events: [], fights: [], chat: [], done: false };
  const pilot: PilotOptions = o.pilot ?? { quests: 'now', loot: 'take' };
  const entryNum = Number(def.id!.slice(6));
  let lastEvent: unknown = null;
  let lastFight: unknown = null;
  const stop = o.until ?? ((x: Game) => x.player.questsDone.includes(entryNum));
  for (let t = 0; t < (o.max ?? 40 * 60_000) && !stop(g); t += CONFIG.tickMs) {
    autopilot(g, pilot);
    g.step();
    const ev = g.zone.event;
    if (ev && ev !== lastEvent) out.events.push(ev.kind);
    lastEvent = ev;
    const f = g.zone.fight;
    if (f && f !== lastFight && f.mob) out.fights.push({ obj: f.obj, line: f.line, mob: f.mob.id, mobs: f.mobs });
    lastFight = f;
    for (const e of g.takeEvents()) if (e.type === 'chat') out.chat.push(e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join(''));
  }
  out.done = g.player.questsDone.includes(entryNum);
  return out;
}
