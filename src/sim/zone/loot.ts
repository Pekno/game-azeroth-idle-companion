import { fill } from '../../content/index.ts';
import { held, resumeTrip } from './tripfight.ts';
import { QUALITIES, type MobDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { bagUp, isBag } from '../bags.ts';
import type { Game } from '../game.ts';
import { knowMember, leaveChance, stays } from '../guild.ts';
import { heroLooter, lootRound, noteDrop, type LootRound } from '../loot-conditions.ts';
import { instantiate, rollLoot } from '../loot-table.ts';
import { know } from '../members.ts';
import { addLoot, mateGot, mateHas, mateNeeds, usable } from '../player.ts';
import { gathererFor, heroShort, profName, skinReq } from '../professions.ts';
import { isForQuest, wantsQuestItem } from '../quest-items.ts';
import { walkRegen } from '../regen.ts';
import { canWear, isCosmetic } from '../items.ts';
import { mateTalents } from '../talents.ts';
import { listSegs, msg } from '../text.ts';
import type { Item, Mate, Trait } from '../types.ts';
import { afterStep } from './step.ts';
import { finishObjective, refreshLog } from './log.ts';
import type { Pickup } from './types.ts';
import { skinnable } from './pack.ts';
import { startGather, restOrWait } from './cast.ts';
import { zoneLeave } from './invite.ts';

const Z = CONFIG.zone;

/**
 * One kill's worth of a monster's loot table. Its quest rows drop (Classic's rule) while the hero holds a quest that still needs
 * the item: the bag and what the earlier kills of the fight dropped (the round's `rolled`, not in the bag yet) hold less than the line asks.
 * The rows' conditions are the hero's and a Unique item stops at the count the hero can hold (loot-conditions.ts heroLooter: the round
 * also counts the Unique copies the fight dropped, and says a cut copy's line once).
 */
export function mobDrops(g: Game, f: { mob: MobDef }, round: LootRound = lootRound()): Array<{ it: Item; count: number }> {
  const out: Array<{ it: Item; count: number }> = [];
  const wants = (item: string, pending: number): boolean => wantsQuestItem(g, item, pending + (round.rolled.get(item) ?? 0));
  const drops = rollLoot(g.rng.loot, g.content, f.mob.loot, heroLooter(g, round, wants));
  for (const d of drops) {
    const it = instantiate(g.content, d.id, g.rng.loot);
    if (!it) continue;
    out.push({ it, count: d.count });
    if (it.kind === 'quest' || g.content.items[d.id]?.unique) noteDrop(round, d.id, d.count);
  }
  return out;
}

/** The hero's drop in the loot window: their own gear and the bags they would wear as `won` (auto-equip, the loot log), the rest for the innkeeper. */
export function heroDrop(g: Game, it: Item, count: number, pickup: Pickup): void {
  if ((it.slot && it.quality !== 'gray' && usable(g, it)) || (it.quality !== 'gray' && bagUp(g, it))) pickup.push({ it, count: 1, won: true });
  else pickup.push({ it, count });
}

/** A partner's gear won (a roll, their turn): the loot log, and a partner on the road likes you more. */
function mateGets(g: Game, m: Mate, it: Item, how: string): void {
  addLoot(g, it, m.name, how);
  mateGot(g, m, it);
  if (m.temp) m.affinity = (m.affinity ?? Z.affinity.start) + Z.affinity.perItem;
}

/**
 * Group Loot's roll (CONFIG.zone.groupLoot), settled at once: a ninja Needs everything and takes it; else those who can
 * use it Need (the hero by `usable`, a partner by `mateNeeds`: it suits them and is an upgrade for their gear) and one of them wins, else everyone Greeds and anyone
 * wins (the hero's Greed on what they can't use goes to the innkeeper).
 */
function groupRoll(g: Game, it: Item, pickup: Pickup, leavers: Set<Mate>): void {
  const r = g.rng.loot;
  const nin = g.group.find((m) => m.traits.includes('ninja'));
  if (nin) {
    know(g, nin, 'ninja');
    g.say(msg`${nin.name} a fait Besoin sur ${it} et le remporte.`, 'gold', 'loot');
    addLoot(g, it, nin.name, 'Besoin (ninja)');
    mateGot(g, nin, it);
    const others = g.group.filter((m) => !m.me && m !== nin);
    g.say(`[Groupe] ${others.length ? `${r.pick(others).name} : ${g.content.barks.zoneNinjaComplaint}` : `${nin.name} : ${g.content.barks.ninjaBrag}`}`, 'party');
    nin.affinity = (nin.affinity ?? Z.affinity.start) + Z.affinity.ninja;
    return;
  }
  // A bag that adds cells is the hero's to Need; the partners model no inventory, so they never do.
  // A greedy partner Needs whatever their class can wear at their level (loot.ts), a piece no use to their role too.
  const greedy = (m: Mate): boolean => !m.me && m.traits.includes('greedy') && !!it.slot && !isBag(it) && !isCosmetic(it) && !mateHas(g, m, it) && canWear(it, g.content, m.cls, m.level ?? g.player.level, mateTalents(g, m));
  const needs = (m: Mate): boolean => (isBag(it) ? !!m.me && bagUp(g, it) : m.me ? usable(g, it) && !isCosmetic(it) : mateNeeds(g, m, it) || greedy(m));
  let need = it.slot || isBag(it) ? g.group.filter(needs) : [];
  for (const m of need) if (!m.me && m.traits.includes('greedy') && !mateNeeds(g, m, it)) learn(g, m, 'greedy', true);
  // A generous partner leaves what the hero Needs to them (the dungeon's rule): they pass, and the hero learns it.
  if (need.some((m) => m.me)) {
    for (const m of need.filter((x) => !x.me && x.traits.includes('generous') && mateNeeds(g, x, it))) {
      if (!m.known.includes('generous')) {
        learn(g, m, 'generous');
        g.say(msg`[Groupe] ${m.name} : « Prends-le, ${it} te va mieux. » (${g.content.traits.generous})`, 'party');
      }
      need = need.filter((x) => x !== m);
    }
  }
  const w = r.pick(need.length ? need : g.group);
  const how = need.length ? 'Besoin' : 'Cupidité';
  if (w.me) heroDrop(g, it, 1, pickup);
  else {
    g.say(msg`${w.name} remporte : ${it} (${how}).`, 'faint', 'loot');
    mateGets(g, w, it, how);
  }
  // A ragequitter who Needed and lost the roll may leave (the dungeon's lever); it happens once the corpse is done with.
  for (const m of need) {
    if (m === w || m.me || !(m.temp || m.comp) || !m.traits.includes('ragequit') || stays(m, false)) continue;
    if (r.chance(leaveChance(g, m, CONFIG.tags.rules.ragequit.leaveOnLostNeed ?? 0))) leavers.add(m);
  }
}

/** The player learns a tag of a partner on the road (Mate.known, and a guild member's saved record); `say` the tag's line when it is new. */
export function learn(g: Game, m: Mate, tag: Trait, say = false): void {
  const gm = !m.me && (m.guild || m.comp) ? g.member(m.name) : undefined;
  if (gm) knowMember(g, gm, tag, false);
  if (m.known.includes(tag)) return;
  know(g, m, tag);
  const line = g.content.barks.tagFound[tag];
  if (say && line) g.say(fill(line, { who: m.name }), 'dim');
}

/**
 * One corpse's (or a road chest's) drops by Classic's Group Loot: alone, everything is the hero's; in a group, an item
 * of `rollFrom` or better is rolled for (groupRoll), and the rest goes to the corpse's looter, one member in turn
 * (drawn, like a dungeon's pickUp): the hero's waits in the loot window, a partner's is said in one line.
 */
export function corpseLoot(g: Game, drops: ReadonlyArray<{ it: Item; count: number }>, pickup: Pickup): void {
  if (g.group.length <= 1) {
    for (const d of drops) heroDrop(g, d.it, d.count, pickup);
    return;
  }
  const looter = g.rng.loot.pick(g.group);
  const theirs: Array<{ it: Item; n: number }> = [];
  const leavers = new Set<Mate>();
  for (const d of drops) {
    // A quest item is the hero's alone (the mates don't want it; it drops for their quest), while the quest still needs it: the
    // fight's drops waiting in the loot window count (past the count it is an ordinary drop, #164).
    if (isForQuest(g, d.it, pickup.reduce((n, w) => n + (w.it.id === d.it.id ? w.count : 0), 0))) heroDrop(g, d.it, d.count, pickup);
    else if (QUALITIES.indexOf(d.it.quality) >= QUALITIES.indexOf(Z.groupLoot.rollFrom)) groupRoll(g, d.it, pickup, leavers);
    else if (looter.me) heroDrop(g, d.it, d.count, pickup);
    else {
      theirs.push({ it: d.it, n: d.count });
      if (d.it.slot && d.it.quality !== 'gray') mateGets(g, looter, d.it, 'Ramassé');
    }
  }
  if (theirs.length) g.say([`${looter.name} reçoit `, ...listSegs(theirs), '.'], 'faint', 'loot');
  // The ragequitters who lost a Need leave in anger: a line, and no offer to recruit them.
  for (const m of leavers) {
    if (!g.group.includes(m)) continue;
    learn(g, m, 'ragequit', true);
    g.say(`[Groupe] ${m.name} : ${g.rng.loot.pick(g.content.barks.ragequitLeaves)}`, 'party');
    zoneLeave(g, m, 'a quitté le groupe.', false);
  }
}

/** The hero's part of a group's coins (Classic's: split evenly, the remainder lost). */
export const coinShare = (g: Game, copper: number): number => Math.floor(copper / Math.max(1, g.group.length));

/**
 * The loot window is closed (or there was none): what the step's end leads to, from the state (nothing new is saved).
 * A quest whose objective is met: its turn-in (the reward frame). A quest in hand is its objective going on: waves and
 * ambushes don't wait for a meal, collecting may rest; else the step was counted, and the next one comes (the inn after
 * the last). The walk to it is skipped for the time the group stood there (`z.t` in the `loot` phase): it already stood.
 */
export function lootDone(g: Game): void {
  const z = g.zone;
  // The corpses of a fight won are looked at once for a skinning, a cast per corpse and a second loot window (sim/professions.ts).
  const f = z.fight;
  if (f && !f.skinned && f.combat.over === 'win') {
    f.skinned = true;
    const sk = skinnable(f);
    if (sk?.mob.skin) {
      const req = skinReq(sk.level);
      const who = gathererFor(g, 'skinning', req);
      if (who) {
        z.cast = { line: null, spell: 0, ms: 0, why: 'skin', from: 0, gather: { prof: 'skinning', who, req, left: sk.n, pickup: [], name: sk.mob.name, src: 'skin', loot: sk.mob.skin, uses: 0 } };
        return startGather(g);
      }
      if (heroShort(g, 'skinning', req)) g.say(`Il te faudrait ${profName(g.content, 'skinning')} (${req}) pour dépecer ${sk.mob.name}.`, 'faint');
    }
  }
  // A fight on a trip's way: the trip goes on from where it held, the outing's step is not touched.
  // (Won: said here and not in `resumeTrip`, which also puts the trip back after a death, already said by `death`.)
  if (held(g)) {
    g.emit({ type: 'tripFight', died: false, gaveUp: false });
    return resumeTrip(g);
  }
  const stood = z.phase === 'loot' ? z.t : 0;
  // The group stood out of combat at the corpse and regenerated as in Classic, counted here once: the walk then skips that much of itself (walkSkipped) and regenerates only what it still walks.
  if (stood > 0) walkRegen(g, stood);
  const t = z.task;
  // What the bag holds is what the quests count: said now for every quest of the log, and each one met is ready (an ambush first, if the gathering drew one).
  refreshLog(g);
  // The quest this step works is met: the step is over.
  if (t?.done && z.track[z.outing]?.kind === 'objective') return finishObjective(g, t, stood);
  // The next pull, ambush or event comes at once, unless the hero is under what it costs (restOrWait: the meal's floor).
  if (t) return restOrWait(g, stood);
  afterStep(g, stood);
}
