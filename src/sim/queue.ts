import { pl, tr } from '../i18n/index.ts';
import type { DungeonDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { stopNight } from './bg/night.ts';
import { MAX_PLACES, queueable } from './guild.ts';
import { bandGs, grayLevel } from './levels.ts';
import { guildMate, meMate, newMember, strangerLevel } from './members.ts';
import { newSeed, type Rng } from './rng.ts';
import { createRun } from './run.ts';
import { settleLoot } from './loot-window.ts';
import { wishedIn } from './wishlist.ts';
import { townErrands } from './zone.ts';
import { clamp, fmtT, ROLE_LABEL, ROLE_NOUN } from './text.ts';
import type { GuildMember, Mate, Role } from './types.ts';
import { ROLES } from './types.ts';

const Q = CONFIG.queue;

export interface QueueSlot {
  role: Role;
  who: Mate | null;
  /** Queue time at which a stranger fills the slot. */
  at: number;
}

export interface ProposalPlan {
  slot: QueueSlot;
  at: number;
  /** This stranger will refuse the proposal. */
  dec: boolean;
  /** …because of the hero's gear (« gs ? »). */
  gs?: boolean;
  ok: boolean;
}

export type QueueDest = { random: true } | { random: false; list: DungeonDef[] };

export interface QueueState {
  phase: 'queue' | 'wait' | 'prop' | 'go';
  t: number;
  wt: number;
  pt: number;
  slots: QueueSlot[];
  dest: QueueDest;
  label: string;
  myRole: Role;
  final: { dungeon: DungeonDef; source: string } | null;
  /** The dungeon of more than five the queue grew its seats for (propose): it keeps it when the seats are filled, instead of drawing again. */
  chosen: DungeonDef | null;
  /** The wait's factor for a seat of the finder (the hero's role, their ranks), kept for the seats a bigger dungeon adds. */
  waitK: number;
  meReady: boolean;
  /** Accepted through the "accept automatically" option (no proposal popup). */
  autoAccepted: boolean;
  /** A stranger already refused once: no second refusal. */
  declined: boolean;
  plan: ProposalPlan[];
  proposalId: number;
}

export interface QueueRequest {
  roles: Role[];
  random: boolean;
  /** Dungeon ids, for specific dungeons. */
  dungeons: string[];
}

/** The seats a dungeon of more than five adds to the hero's five, by role (CONFIG.dungeon.seats less one tank, one healer and three damage dealers). */
export function extraSeats(d: DungeonDef): Role[] {
  const own = CONFIG.dungeon.seats[d.size ?? 5];
  if (!own) return [];
  const left = { tank: own.tank - 1, heal: own.heal - 1, dps: own.dps - 3 };
  return ROLES.flatMap((role) => Array.from({ length: Math.max(0, left[role]) }, () => role));
}

export const isLocked = (g: Game, d: DungeonDef): boolean => g.player.level < d.minLevel - Q.lockMargin;

/** How many guild members may come along to a dungeon (« Places de guilde »: the companion's and the bought ones). */
export const guildPlaces = (g: Game): number => (g.player.guild.founded ? clamp(g.player.guild.places, 0, MAX_PLACES) : 0);

/**
 * How far the hero's gear score falls short of what a dungeon asks for (its recommended score), 0..1. With the seat's `role`,
 * that seat's score (Game.seatGearScore: off-spec, × CONFIG.offSpec.gearK).
 */
export const gsShortfall = (g: Game, d: DungeonDef, role?: Role): number =>
  clamp(1 - (role ? g.seatGearScore(role) : g.gearScore()) / Math.max(1, bandGs(d)), 0, 1);

/**
 * A stranger's chance to refuse a proposal for this dungeon on top of the usual one (CONFIG.queue.gsRefusal): from 0
 * with the recommended gear up to max − declineChance at a shortfall of `at`, so that both together reach `max`.
 */
export const gsRefusalChance = (g: Game, d: DungeonDef, role?: Role): number => {
  const G = Q.gsRefusal;
  return Math.min(1, gsShortfall(g, d, role) / G.at) * (G.max - Q.declineChance);
};
/**
 * The lowest level a member may be to take one of the guild's places in a queue: CONFIG.guild.levelBehind under the hero
 * for the random dungeon, else the unlock level of the lowest dungeon queued for (minLevel − lockMargin). No top: a
 * member over the hero comes along (the XP split is the genre's deterrent).
 */
export function guildFloor(g: Game, dest: QueueDest): number {
  if (dest.random || !dest.list.length) return g.player.level - CONFIG.guild.levelBehind;
  return Math.min(...dest.list.map((d) => d.minLevel)) - Q.lockMargin;
}

/**
 * The dungeons a queue may be proposed: the list, or, for the random dungeon, those unlocked whose top the hero is at
 * most randomMaxMargin over (the first three when none is).
 */
export function candidates(g: Game, dest: QueueDest): DungeonDef[] {
  if (!dest.random) return dest.list;
  const ok = g.content.dungeons.filter((x) => !isLocked(g, x) && g.player.level <= x.maxLevel + Q.randomMaxMargin);
  return ok.length ? ok : g.content.dungeons.slice(0, 3);
}

/**
 * A dungeon under a member's level: every monster of it gray to them (its packs and bosses, levels.ts grayLevel), so no
 * XP, nor, at the cap, anything of theirs. A guild member doesn't come along to one (Classic's rule as the reason, no
 * invented one).
 */
export const outgrown = (level: number, d: DungeonDef): boolean =>
  Math.max(d.maxLevel, ...d.bosses.map((b) => b.level), ...d.packs.map((x) => x.level)) <= grayLevel(level);

/**
 * A member takes one of the guild's places in a queue: free and of a level for it (guild.ts queueable, guildFloor), with
 * a dungeon of it not under their level (outgrown).
 */
export const joins = (g: Game, m: GuildMember, dest: QueueDest, floor = guildFloor(g, dest)): boolean =>
  queueable(m, floor) && candidates(g, dest).some((d) => !outgrown(m.level, d));

/** The level the first dungeon unlocks at. */
export const firstDungeonLevel = (g: Game): number => Math.min(...g.content.dungeons.map((d) => d.minLevel - Q.lockMargin));
export const inQueue = (g: Game): boolean => !!g.queue && g.queue.phase !== 'go';

function arrival(r: Rng, role: Role): number {
  const [a, b] = Q.arrivalMs[role];
  return r.range(a, b);
}

export function startQueue(g: Game, req: QueueRequest): boolean {
  const p = g.player;
  const r = g.rng.queue;
  if (g.mode !== 'zone') {
    g.say(tr('Tu es déjà dans un donjon.'), 'red');
    return false;
  }
  if (g.queue) return false;
  if (p.deserterMs > 0) {
    g.say(tr`Malus de déserteur : encore ${fmtT(p.deserterMs)} avant de relancer la recherche.`, 'red');
    return false;
  }
  // The hero's spec first when it is ticked, then the other ticked roles in finder order: a seat that is not the spec
  // plays off-spec (run.ts), which the finder allows.
  const roles = [...ROLES].filter((x) => req.roles.includes(x) && g.hero.roles.includes(x)).sort((a, b) => Number(b === g.hero.role) - Number(a === g.hero.role));
  if (!roles.length) {
    g.say(req.roles.length ? tr`${g.hero.gender === 'f' ? tr('Une') : tr('Un')} ${g.hero.clsName.toLowerCase()} ne peut pas tenir ce rôle.` : tr('Coche au moins un rôle.'), 'red');
    return false;
  }
  let label: string;
  let dest: QueueDest;
  if (req.random) {
    // A new hero levels in the zones first: the random dungeon opens with the first dungeon.
    if (g.content.dungeons.every((d) => isLocked(g, d))) {
      g.say(tr`Aucun donjon à ton niveau : la recherche s’ouvre au niveau ${firstDungeonLevel(g)}.`, 'red');
      return false;
    }
    label = tr('Donjon aléatoire');
    dest = { random: true };
  } else {
    const list = g.content.dungeons.filter((d) => req.dungeons.includes(d.id) && !isLocked(g, d));
    if (!list.length) {
      g.say(tr('Sélectionne au moins un donjon.'), 'red');
      return false;
    }
    label = list.length === 1 ? list[0].name : tr`${list.length} donjons`;
    dest = { random: false, list };
  }

  const slots: QueueSlot[] = (['tank', 'heal', 'dps', 'dps', 'dps'] as Role[]).map((role) => ({ role, who: null, at: 0 }));
  // Only a member of the founded guild comes along: a recruit of the guild-to-be walks in the zone, never queues. The guild's places take those free now
  // (online, not in a dungeon of their own) and of a level for the queue (guildFloor).
  const floor = guildFloor(g, dest);
  const comp = p.guild.founded && g.companion() ? g.companion() : null;
  const c = comp && joins(g, comp, dest, floor) ? comp : null;
  // The hero leaves their first role to the companion when they picked several.
  const pref = c && roles.length > 1 && roles[0] === c.role ? roles.slice(1) : roles;
  const myRole = pref[0];
  slots[slots.findIndex((s) => s.role === myRole)].who = meMate(g, myRole);
  // The guild's places (Phase E): the companion first, then the free members by role, those closest to the hero's
  // level first (a 60 comes along when nobody nearer is on: the XP split, run.ts), the finder the rest.
  let places = guildPlaces(g);
  const fromGuild: string[] = [];
  const place = (m: GuildMember): boolean => {
    const k = places > 0 ? slots.findIndex((s) => !s.who && s.role === m.role) : -1;
    if (k < 0) return false;
    slots[k].who = guildMate(m, m.name === p.companion);
    places--;
    return true;
  };
  if (c) place(c);
  const gap = (m: GuildMember) => Math.abs(m.level - p.level);
  r.shuffle(g.members.filter((m) => m.name !== p.companion && joins(g, m, dest, floor)))
    .sort((a, b) => gap(a) - gap(b))
    .forEach((m) => {
      if (place(m)) fromGuild.push(m.name);
    });
  const RF = Q.repFactor;
  const repK = clamp(1 + (RF.pivot - p.rep) / RF.div, RF.min, RF.max);
  const k = Q.myRoleMult[myRole] * (roles.length > 1 ? Q.multiRoleMult : 1) * repK;
  slots.forEach((s) => {
    if (!s.who) s.at = k * arrival(r, s.role);
  });
  // A single dungeon of more than five (Upper Blackrock Spire) is asked for with its ten seats from the start.
  if (!dest.random && dest.list.length === 1) for (const role of extraSeats(dest.list[0])) slots.push({ role, who: null, at: k * arrival(r, role) });

  g.queue = {
    phase: 'queue', t: 0, wt: 0, pt: 0, slots, dest, label, myRole,
    final: null, chosen: null, waitK: k, meReady: false, autoAccepted: false, declined: false, plan: [], proposalId: 0,
  };
  const shown = req.roles.filter((x) => roles.includes(x)).map((x) => ROLE_LABEL[x]).join(', ');
  const withC = c && slots.some((s) => s.who?.name === c.name);
  g.say(tr`Inscrit en ${shown} : ${label}${withC ? tr` (avec ${c.name})` : ''}. Tu continues tes quêtes en attendant.`, 'gold');
  if (fromGuild.length) g.say(tr`[Guilde] ${fromGuild.join(', ')} rejoint ta file.`, 'guild', 'guild');
  g.touch('queue');
  return true;
}

export function leaveQueue(g: Game, text: string | null = tr('Tu as quitté la file.')): void {
  if (!g.queue) return;
  g.queue = null;
  if (text !== null) g.say(text, 'red');
  g.touch('queue');
}

function propose(g: Game): void {
  const q = g.queue!;
  const r = g.rng.queue;
  const p = g.player;
  let dungeon: DungeonDef;
  let source: string;
  // The guild members seated, at their level now: among the candidates, those under none of theirs, when there are any.
  const guildies = q.slots.filter((s) => s.who!.guild);
  const levelOf = (s: QueueSlot) => g.member(s.who!.name)?.level ?? s.who!.level ?? p.level;
  let pool = candidates(g, q.dest);
  const fit = pool.filter((x) => guildies.every((s) => !outgrown(levelOf(s), x)));
  if (fit.length) pool = fit;
  if (q.dest.random) {
    // « Préférer ma liste de souhaits »: among them, those that drop a wished item, when there are any (one draw either way).
    const wished = g.settings.wishFirst ? pool.filter((x) => wishedIn(g, x).length > 0) : [];
    if (wished.length) pool = wished;
    dungeon = r.pick(pool);
    source = tr('Donjon aléatoire');
  } else {
    dungeon = r.pick(pool);
    source = dungeon.name;
  }
  // A dungeon of more than five (Upper Blackrock Spire) keeps the one drawn while its seats are filled.
  if (q.chosen && pool.includes(q.chosen)) {
    dungeon = q.chosen;
    source = q.dest.random ? tr('Donjon aléatoire') : dungeon.name;
  }
  // A guild member it is under (none could suit them all) passes: their place goes back to the finder.
  const out = guildies.filter((s) => outgrown(levelOf(s), dungeon));
  if (out.length) {
    for (const s of out) {
      g.say(tr`[Guilde] ${s.who!.name} : ${dungeon.name} ? Plus rien à y gagner à mon niveau, je passe.`, 'guild', 'guild');
      s.who = null;
      s.at = q.t + r.range(...Q.requeueMs);
    }
    q.phase = 'queue';
    g.touch('queue');
    return;
  }
  // It is made for more than five: the finder looks for the rest of its seats (the hero's group of five stays the first five), then proposes again.
  const more = extraSeats(dungeon).slice(q.slots.length - 5);
  if (more.length) {
    q.chosen = dungeon;
    for (const role of more) q.slots.push({ role, who: null, at: q.t + q.waitK * arrival(r, role) });
    g.say(tr`${dungeon.name} se fait à ${dungeon.size} : la file cherche ${more.length} joueur${pl(more.length)} de plus.`, 'gold');
    q.phase = 'queue';
    g.touch('queue');
    return;
  }
  // The strangers, at a level of the dungeon's range (members.ts strangerLevel).
  for (const s of q.slots) if (!s.who!.me && !s.who!.guild) s.who!.level = strangerLevel(g, r, dungeon);
  q.final = { dungeon, source };
  q.phase = 'prop';
  q.pt = 0;
  q.meReady = q.autoAccepted = g.settings.autoAccept;
  q.proposalId = g.nextId();
  // One stranger may refuse, once (their own reasons); and, every time, for the hero's gear when it falls short.
  const strangers = q.slots.filter((s) => !s.who!.me && !s.who!.guild);
  let refuser = !q.declined && strangers.length && r.chance(Q.declineChance) ? r.pick(strangers) : null;
  let gs = false;
  const gsK = refuser || !strangers.length ? 0 : gsRefusalChance(g, dungeon, q.myRole);
  if (gsK > 0 && r.chance(gsK / (q.declined ? 1 : 1 - Q.declineChance))) {
    refuser = r.pick(strangers);
    gs = true;
  }
  q.plan = q.slots
    .filter((s) => !s.who!.me)
    .map((s) => ({
      slot: s,
      at: s.who!.guild ? r.range(...Q.acceptMs.guild) : r.range(...Q.acceptMs.stranger),
      dec: s === refuser,
      ...(s === refuser && gs ? { gs } : {}),
      ok: false,
    }));
  if (q.autoAccepted) g.say(tr`Proposition acceptée automatiquement : ${source}.`, 'gold');
  g.touch('queue');
}

export function acceptProposal(g: Game): void {
  const q = g.queue;
  if (!q || q.phase !== 'prop' || q.meReady) return;
  q.meReady = true;
  g.touch('queue');
}

function refuse(g: Game, plan: ProposalPlan): void {
  const q = g.queue!;
  if (plan.gs) {
    const d = q.final!.dungeon;
    g.say(tr`[Groupe] ${plan.slot.who!.name} : ${g.rng.queue.pick(g.content.barks.gsRefusal)}`, 'party');
    g.say(tr`Un ${ROLE_NOUN[plan.slot.role]} a refusé la proposition : ton équipement (${g.seatGearScore(q.myRole)}) est loin des ${bandGs(d)} conseillés pour ${d.name}. Retour en file, ta priorité est conservée.`, 'red');
  } else g.say(tr`Un ${ROLE_NOUN[plan.slot.role]} a refusé la proposition. Retour en file, ta priorité est conservée.`, 'red');
  q.declined = true;
  plan.slot.who = null;
  plan.slot.at = q.t + g.rng.queue.range(...Q.requeueMs);
  q.phase = 'queue';
  g.touch('queue');
}

/** Everyone is ready: the zone group breaks up and the teleport starts. */
function teleport(g: Game): void {
  const q = g.queue!;
  const temps = g.group.filter((m) => m.temp);
  if (temps.length) g.say(tr`Tu quittes le groupe de ${temps.map((m) => m.name).join(tr(' et '))} pour le donjon.`, 'faint');
  g.zone.invite = null;
  g.zone.offer = null;
  g.emit({ type: 'teleport', classes: q.slots.map((s) => s.who!.cls) });
  g.touch('pops', 'queue');
}

/** Called once the teleport has played (immediately when headless). */
export function enterDungeon(g: Game): void {
  const q = g.queue;
  if (!q || q.phase !== 'go' || !q.final) return;
  // Called in on the way to the Town: its business first (the restock, the Forge); a loot window open on the road is
  // settled by the player's rule.
  townErrands(g);
  settleLoot(g);
  const seed = newSeed(g.rng.queue);
  // The hero's group is the first five seats; a dungeon made for more has the others beside it (run.ts `others`).
  const seats = q.slots.map((s) => s.who!);
  g.run = createRun(g, q.final.dungeon, seed, seats.slice(0, 5), q.dest.random, null, seats.slice(5));
  g.mode = 'dungeon';
  g.queue = null;
  // The first queue to start cancels the other (sim/bg/queue.ts).
  g.bgQueue = null;
  // A dungeon the hero enters ends the night's evening (sim/bg/night.ts).
  stopNight(g);
  g.emit({ type: 'enterDungeon' });
  g.touch('queue', 'party', 'tracker');
}

export function queueStep(g: Game, dt: number): void {
  const q = g.queue;
  if (!q) return;
  if (q.phase === 'queue') {
    q.t += dt;
    let filled = false;
    for (const s of q.slots) {
      if (!s.who && q.t >= s.at) {
        s.who = newMember(g, g.rng.queue, s.role);
        g.say(tr`File : ${ROLE_NOUN[s.role]} trouvé.`, 'faint');
        filled = true;
      }
    }
    if (filled) {
      g.emit({ type: 'queueFilled' });
      g.touch('queue');
    }
    if (q.slots.every((s) => s.who)) {
      q.phase = 'wait';
      q.wt = 0;
    }
  } else if (q.phase === 'wait') {
    q.wt += dt;
    if (q.wt > Q.fillPauseMs) propose(g);
  } else if (q.phase === 'prop') {
    q.pt += dt;
    for (const p of q.plan) {
      if (!p.ok && q.pt >= p.at) {
        if (p.dec) {
          refuse(g, p);
          return;
        }
        p.ok = true;
        g.touch('queue');
      }
    }
    if (q.meReady && q.plan.every((p) => p.ok)) {
      q.phase = 'go';
      teleport(g);
    } else if (q.pt >= Q.proposalMs && !q.meReady) {
      leaveQueue(g, tr("Tu n'as pas répondu à temps : inscription annulée."));
    }
  }
}
