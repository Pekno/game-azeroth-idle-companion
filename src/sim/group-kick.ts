import { tr } from '../i18n/index.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { changePatience } from './loot.ts';
import { mateMastery } from './mastery.ts';
import { guildMate, newMember } from './members.ts';
import { frameMates } from './auras.ts';
import { active, leaveMember, type Run } from './run.ts';
import { raidGroups } from './raid.ts';
import { stat } from './stats.ts';
import { clamp } from './text.ts';
import type { GuildMember, Mate } from './types.ts';

/*
 * « Exclure du groupe » (the unit menu's, issue #145; the owner, 2026-11-14) and the kick votes, the same rule for everyone:
 * - in the zone's group, the hero puts out whom they want: a partner leaves at once (no recruitment offer: they were put out),
 *   the companion stops walking along;
 * - in a finder dungeon, a vote: each member present judges for themselves (voteChance) and a vote that passes sends a stranger
 *   from the queue (run.ts leaveMember), at no reputation or patience cost; the run's ninja offer starts the same vote, and the
 *   group's own vote on the hero (loot.ts startVote) is counted the same way;
 * - in a raid, no vote: the seat is filled from the guild (an online member free for it, the best geared of the role first), else
 *   a stranger, as the raid's composition fills its seats.
 * A guild member put out of a run or a raid loses CONFIG.loot.loyalty.kickedOut. Nobody leaves in the middle of a fight (its units
 * were built as it began): the leaving waits for its end. Every draw is on the run's stream (`run.rng`).
 */

const L = CONFIG.loot;
const V = L.vote;

/** Whose side someone is on: the hero's (the hero, their guild), another guild's, or nobody's. */
const sideOf = (m: Mate): string | null => (m.me || m.guild || m.comp ? 'hero' : m.rivalGuild ? `guild:${m.rivalGuild}` : null);
const sameSide = (a: Mate, b: Mate): boolean => {
  const s = sideOf(a);
  return s !== null && s === sideOf(b);
};

/** Whether the group has a reason to put the target out: a tag of CONFIG.guild.kick.freeTags seen on them (the hero: `heroReason`). */
const reasonOn = (target: Mate, heroReason: boolean): boolean =>
  target.me ? heroReason : target.known.some((t) => CONFIG.guild.kick.freeTags.includes(t));

/**
 * The chance a member votes yes to put `target` out on `caller`'s call (CONFIG.loot.vote): the reason or none, the voter's own
 * tags, the side they stand on, the group's patience with the hero, and how much better than the target they play.
 */
export function voteChance(g: Game, r: Run, voter: Mate, caller: Mate, target: Mate, reasoned: boolean): number {
  let p = reasoned ? V.reason : V.none;
  for (const t of voter.traits) p += V.tags[t] ?? 0;
  if (sameSide(voter, caller)) p += V.follow;
  if (sameSide(voter, target)) p += V.defend;
  const pleased = (r.patience - 50) / V.patienceDiv;
  if (caller.me) p += pleased;
  else if (target.me) p -= pleased;
  p += (mateMastery(g, voter) - mateMastery(g, target)) / V.masteryDiv;
  return clamp(p, V.min, V.max);
}

/** A vote's count: the yes (the caller's included) and the members present who could vote (all but the target). */
export interface Tally {
  yes: number;
  of: number;
  passed: boolean;
}

/** The members present vote, in seat order, on the run's stream: the caller yes, each other one by voteChance. */
export function castVotes(g: Game, r: Run, caller: Mate, target: Mate, reasoned: boolean): Tally {
  const voters = active(r).filter((m) => m !== target && !m.pet);
  let yes = 0;
  for (const m of voters) {
    if (m === caller) yes++;
    else if (r.rng.chance(voteChance(g, r, m, caller, target, reasoned))) yes++;
  }
  return { yes, of: voters.length, passed: yes >= Math.min(V.need, voters.length) };
}

/** « (3 voix sur 4) ». */
export const tallyText = (t: Tally): string => tr`(${t.yes} voix sur ${t.of})`;

/** Someone the hero can put out: in the group the frames show (the zone's, the run's or the raid's), not the hero, a pet or one gone. */
function targetOf(g: Game, name: string): Mate | null {
  const r = g.run;
  const all = g.mode === 'dungeon' && r ? raidGroups(r).flat() : frameMates(g);
  return all.find((m) => m.name === name && !m.me && !m.pet && !m.gone) ?? null;
}

/** A fight is under way (the zone's or the run's): someone put out leaves at its end. */
function fighting(g: Game): boolean {
  if (g.mode === 'dungeon') return g.run?.mode === 'fight';
  const ph = g.zone.phase;
  return ph === 'come' || ph === 'fight' || ph === 'die';
}

/** Runs `fn` once no fight is under way (at once if none is), in game time. */
function whenCalm(g: Game, fn: () => void): void {
  if (!fighting(g)) fn();
  else g.after(250, () => whenCalm(g, fn));
}

const fem = (m: Pick<Mate, 'gender'>, word: string): string => tr(m.gender === 'f' ? `${word}e` : word);

/**
 * Why the hero can't put this person out now (the unit menu greys « Exclure du groupe » with it), or null: nobody to put out,
 * a run that is over, a vote under way, or one that just failed on them.
 */
export function kickBlock(g: Game, name: string): string | null {
  const m = targetOf(g, name);
  if (!m) return tr('Personne à exclure.');
  const r = g.run;
  if (g.mode !== 'dungeon' || !r) return null;
  if (r.mode === 'over' || r.mode === 'done') return r.raid ? tr('Le raid est fini.') : tr('Le donjon est fini.');
  if (r.raid) return null;
  if (r.kickVote !== null || r.voting) return tr('Un vote est en cours.');
  if ((r.kickAgain[m.name] ?? -Infinity) > r.el) return tr`Un vote contre ${m.gender === 'f' ? tr('elle') : tr('lui')} vient d’échouer.`;
  return null;
}

/** The `kickFromGroup` command: the hero puts someone out of their group (the zone's, the dungeon's by vote, the raid's). */
export function kickFromGroup(g: Game, name: string): boolean {
  const why = kickBlock(g, name);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const m = targetOf(g, name)!;
  const r = g.run;
  if (g.mode !== 'dungeon' || !r) zoneKick(g, m);
  else if (r.raid) raidKick(g, r, m);
  else startHeroVote(g, r, m, null);
  return true;
}

/* ---------- the zone ---------- */

function zoneKick(g: Game, m: Mate): void {
  whenCalm(g, () => {
    if (!g.group.includes(m)) return;
    g.group = g.group.filter((x) => x !== m);
    if (g.player.companion === m.name) {
      // The companion would walk straight back in (guild.ts companionWalk): they stop walking along.
      g.player.companion = null;
      g.say(tr`${m.name} ne t’accompagne plus.`, 'guild', 'guild');
      g.touch('guild', 'save');
    } else g.say(tr`Tu as exclu ${m.name} du groupe.`, 'dim');
    g.touch('party', 'pops');
  });
}

/* ---------- the finder's vote ---------- */

/**
 * The hero calls a vote on `m` (the unit menu, or the run's ninja offer: `ninja`, the item that gave them away). Passed, they are
 * put out and a stranger comes from the queue; failed, they stay and no other vote on them for CONFIG.loot.vote.againMs.
 */
export function startHeroVote(g: Game, r: Run, m: Mate, ninja: 'ninja' | null): void {
  const me = r.mates.find((x) => x.me)!;
  const reasoned = ninja !== null || reasonOn(m, false);
  r.kickVote = m.name;
  g.say(tr`Tu as lancé un vote pour exclure ${m.name}.${reasoned ? tr` Raison : ${ninja ?? reasonName(g, m)}.` : ''}`, 'gold');
  g.touch('pops');
  g.after(L.kickNinja.voteMs, () => {
    if (g.run !== r) return;
    r.kickVote = null;
    if (m.gone || r.mode === 'over' || r.mode === 'done') return;
    const t = castVotes(g, r, me, m, reasoned);
    if (!t.passed) {
      r.kickAgain[m.name] = r.el + V.againMs;
      g.say(tr`Le vote pour exclure ${m.name} a échoué ${tallyText(t)}.`, 'orange');
      g.touch('pops');
      return;
    }
    whenCalm(g, () => {
      if (g.run !== r || m.gone || r.mode === 'over') return;
      leaveMember(g, m, tr`est ${fem(m, 'exclu')} du groupe ${tallyText(t)}.`, L.kickNinja.replaceMs, tr('Recherche d’un remplaçant…'));
      kickedOutLoyalty(g, m);
      if (ninja !== null || m.known.includes('ninja')) {
        stat(g, 'ninjas');
        changePatience(g, L.patience.kickNinjaBonus, g.content.barks.kickGood);
      }
    });
  });
}

/** The tag that gives the group its reason, by its name in the game's words (CONFIG.guild.kick.freeTags, as known). */
const reasonName = (g: Game, m: Mate): string => {
  const t = m.known.find((x) => CONFIG.guild.kick.freeTags.includes(x));
  return t ? (g.content.traits[t] ?? t) : '';
};

/** « Voter son exclusion » on the run's ninja offer: the same vote, its reason the ninja. */
export function voteKick(g: Game): void {
  const r = g.run;
  const k = r?.kickOffer;
  if (!r || !k) return;
  r.kickOffer = null;
  g.touch('pops');
  if (k.mate.gone || r.kickVote !== null || r.voting) return;
  startHeroVote(g, r, k.mate, 'ninja');
}

export function dismissKick(g: Game): void {
  if (g.run) g.run.kickOffer = null;
  g.touch('pops');
}

/** A guild member the hero put out of a run or a raid: CONFIG.loot.loyalty.kickedOut, one line in the guild's chat. */
function kickedOutLoyalty(g: Game, m: Mate): void {
  const gm = m.guild || m.comp ? g.member(m.name) : undefined;
  if (!gm) return;
  gm.loyalty = clamp(gm.loyalty + L.loyalty.kickedOut, 0, 100);
  g.say(tr`[Guilde] ${gm.name} : ${L.loyalty.kickedOut} de loyauté (${fem(gm, 'exclu')} par toi).`, 'guild', 'guild');
  g.touch('guild', 'save');
}

/* ---------- the raid ---------- */

/** The guild member free to take a raid seat of `role`: online, not training or away in a dungeon of their own, of the raid's level, not in it; the best geared first. */
function freeMember(g: Game, r: Run, role: Mate['role']): GuildMember | null {
  const rr = r.raid!;
  if (!g.player.guild.founded) return null;
  const inRaid = new Set([...r.mates, ...rr.others].map((m) => m.name));
  const pool = g.members.filter((m) => m.online && !m.train && !m.busy && m.level >= rr.def.minLevel && m.role === role && !inRaid.has(m.name));
  pool.sort((a, b) => b.gs - a.gs || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return pool[0] ?? null;
}

function raidKick(g: Game, r: Run, m: Mate): void {
  whenCalm(g, () => {
    const rr = r.raid;
    if (g.run !== r || !rr || m.gone || r.mode === 'over') return;
    m.gone = true;
    rr.members = rr.members.filter((n) => n !== m.name);
    g.say(tr`${m.name} est ${fem(m, 'retiré')} du raid.`, 'red');
    g.say(tr('Recherche d’un remplaçant…'), 'faint');
    kickedOutLoyalty(g, m);
    g.touch('party');
    g.after(L.kickNinja.replaceMs, () => {
      if (g.run !== r || r.mode === 'over' || r.mode === 'done') return;
      const list = r.mates.includes(m) ? r.mates : rr.others.includes(m) ? rr.others : null;
      if (!list) return;
      const gm = freeMember(g, r, m.role);
      const next: Mate = gm ? { ...guildMate(gm, false), role: m.role } : newMember(g, r.rng, m.role, false, false, undefined, false, { cls: m.cls });
      list[list.indexOf(m)] = next;
      if (gm) {
        rr.members.push(gm.name);
        g.say(tr`${next.name} (membre de ta guilde) prend la place de ${m.name}.`, 'guild', 'guild');
      } else g.say(tr`${next.name} (${tr(next.cls)}) a rejoint le raid.`, 'dim');
      g.touch('party', 'guild');
    });
  });
}
