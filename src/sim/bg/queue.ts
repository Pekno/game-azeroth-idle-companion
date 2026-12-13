import type { BattlegroundDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { available, seated } from '../guild.ts';
import { settleLoot } from '../loot-window.ts';
import { leaveQueue } from '../queue.ts';
import { newSeed, Rng } from '../rng.ts';
import { createMatch } from './engine.ts';
import { bgEnd } from './hero.ts';
import { resultOf, stopNight } from './night.ts';
import { bracketFor, rollTeams, type GuildSeat } from './roster.ts';
import { RULES } from './rules.ts';
import type { GuildMember } from '../types.ts';

/*
 * The battleground's queue, as the dungeon's: a command, a wait while the hero quests (CONFIG.bg.queue.waitMs, game time), then the match starts
 * at the first tick the hero is alive with no fight under way on the road. Leaving a match is a desertion: 15 min without queueing again
 * (`Player.bg.deserterMs`, set when the match starts and cleared when it ends, so a save written mid-match holds the full wait). No chat line:
 * the window that reaches this is #241's.
 */

const B = CONFIG.bg;

/** A queued battleground: its id, the wait left (game ms), then the proposal (`pt` ms of it so far, `accepted` by the player or the auto-accept). */
export interface BgQueueState {
  bg: string;
  left: number;
  phase: 'wait' | 'prop';
  pt: number;
  accepted: boolean;
  /** The calendar night that queued (sim/bg/night.ts): its proposal is accepted by itself and its match carries the id. */
  night?: number;
}

/** Why the hero cannot queue for `bg` now, or null. */
export function bgQueueBlock(g: Game, bg: string): string | null {
  const def = g.content.pvp?.battlegrounds.find((b) => b.id === bg);
  if (!def || !RULES[bg]) return 'unknown';
  if (g.mode !== 'zone') return g.mode === 'bg' ? 'match' : 'dungeon';
  if (g.bgQueue) return 'queued';
  if (g.player.level < def.minLevel) return 'level';
  if (g.player.bg.deserterMs > 0) return 'deserter';
  return null;
}

/** The command: queues for `bg` (the wait drawn on `rng.bg`). False when refused (bgQueueBlock). */
export function bgQueue(g: Game, bg: string): boolean {
  if (bgQueueBlock(g, bg)) return false;
  g.bgQueue = { bg, left: Math.round(g.rng.bg.range(...B.queue.waitMs)), phase: 'wait', pt: 0, accepted: false };
  g.touch('bg');
  return true;
}

/** The command: drops the queue (false when there was none). */
export function bgLeave(g: Game): boolean {
  const q = g.bgQueue;
  if (!q) return false;
  g.bgQueue = null;
  if (q.phase === 'prop') g.emit({ type: 'bgDeclined', bg: q.bg, expired: false });
  g.touch('bg');
  return true;
}

/** The command: accepts the proposal (false when there is none, or it is already accepted). The match starts at the first tick the hero is free. */
export function bgAccept(g: Game): boolean {
  const q = g.bgQueue;
  if (!q || q.phase !== 'prop' || q.accepted) return false;
  q.accepted = true;
  g.touch('bg');
  return true;
}

/** The command: the hero leaves the match he is in, a deserter: the match is lost, the honor of his kills kept, the 15 min left running. */
export function bgQuit(g: Game): boolean {
  if (!g.match || g.mode !== 'bg') return false;
  stopNight(g);
  bgEnd(g, g.match, true);
  return true;
}

/** The command: the catch-up's overrun ends a match that outlasted it: lost, counted as a loss, no deserter wait and no renown cost. */
export function bgForfeit(g: Game): boolean {
  if (!g.match || g.mode !== 'bg') return false;
  bgEnd(g, g.match, false, true);
  return true;
}

/** The hero is on the road, alive, with no fight under way (the zone keeps its last fight's record after it, so the phase says). */
const free = (g: Game): boolean => g.mode === 'zone' && g.group[0]!.hp > 0 && !['come', 'fight', 'die', 'dead', 'mourn', 'fallen'].includes(g.zone.phase);

/** The guild members who could come: free, in the hero's bracket (their level now), none seated elsewhere (founded guild only). */
export function guildCandidates(g: Game, def?: BattlegroundDef): GuildMember[] {
  if (!g.player.guild.founded) return [];
  const { lo, hi } = bracketFor(def, g.player.level);
  return g.members.filter((m) => available(m) && !seated(g, m.name) && m.level >= lo && m.level <= hi);
}

/** The guild members who come: the candidates, at most the team less the hero, shuffled on `rng.bg`. */
function guildSeats(g: Game, def: BattlegroundDef): GuildSeat[] {
  if (!g.player.guild.founded) return [];
  const ok = guildCandidates(g, def);
  return g.rng.bg.shuffle(ok).slice(0, def.maxPlayers - 1).map((m) => ({ name: m.name, race: m.race, cls: m.cls, gender: m.gender, role: m.role === 'heal' ? 'heal' : 'dps', level: m.level }));
}

/** Starts the match of the queued battleground: the road is left as a dungeon's is, the guild members come, the deserter's wait begins. */
export function startMatch(g: Game, bg: string): void {
  const def = g.content.pvp!.battlegrounds.find((b) => b.id === bg)!;
  settleLoot(g);
  g.zone.invite = null;
  g.zone.offer = null;
  leaveQueue(g, null);
  const night = g.bgQueue?.night;
  g.bgQueue = null;
  const seats = guildSeats(g, def);
  const seed = newSeed(g.rng.bg);
  const teams = rollTeams(g, new Rng(seed).fork(), def, seats);
  g.match = createMatch(g, def, RULES[bg]!, seed, teams);
  if (night !== undefined) {
    g.match.night = night;
    const ev = g.player.calendar.events.find((e) => e.id === night);
    if (ev) {
      ev.done = true;
      delete resultOf(ev).block;
    }
  }
  g.player.bg.deserterMs = B.deserterMs;
  g.mode = 'bg';
  g.emit({ type: 'bgStart', bg, ...(night !== undefined ? { night } : {}) });
  g.touch('bg', 'queue', 'save', 'hud', 'tracker', 'party', 'guild');
}

/** One tick: the wait, then the proposal (the match starts at the first tick it is accepted and the hero free, or it expires with no deserter). */
export function bgQueueStep(g: Game, dt: number): void {
  const q = g.bgQueue;
  if (!q || g.mode !== 'zone') return;
  if (q.phase === 'wait') {
    q.left = Math.max(0, q.left - dt);
    if (q.left > 0 || !free(g)) return;
    q.phase = 'prop';
    q.pt = 0;
    q.accepted = g.settings.autoAccept || q.night !== undefined;
    g.emit({ type: 'bgProposal', bg: q.bg, auto: q.accepted });
    g.touch('bg');
  } else q.pt += dt;
  if (q.accepted && free(g)) startMatch(g, q.bg);
  else if (q.pt >= B.queue.proposalMs && !q.accepted) {
    g.bgQueue = null;
    g.emit({ type: 'bgDeclined', bg: q.bg, expired: true });
    g.touch('bg');
  }
}
