import { tr } from '../i18n/index.ts';
import { fill } from '../content/index.ts';
import { CONFIG } from './config.ts';
import { stat } from './stats.ts';
import type { Game } from './game.ts';
import { equipMember } from './guild.ts';
import { know } from './members.ts';
import { ME, addBag, addLoot, isUp, mateGot, mateHas, mateNeeds, mateSuits, mateWants, usable } from './player.ts';
import { canWear, isCosmetic } from './items.ts';
import { mateTalents } from './talents.ts';
import { active, learnTag, ragequit, type Run } from './run.ts';
import { clamp, itemInLine, msg, type Seg } from './text.ts';
import { heroRank, strangerNeed } from './rep.ts';
import { mateMastery } from './mastery.ts';
import { castVotes, tallyText, type Tally } from './group-kick.ts';
import type { Item, Mate, RollChoice, RollPolicy } from './types.ts';
import { raidMates, raidRollStep, type RaidLoot } from './raid.ts';
import { lacksPiece } from './sets.ts';
import { isWished } from './wishlist.ts';

const L = CONFIG.loot;
const PAT = L.patience;

/**
 * What a teammate will roll, and when. Drawn when the item drops (the run's stream, a fixed number of draws), decided
 * when their time comes (planChoice): a stranger's Need on an item they can use depends on the hero's rank, and on
 * whether the hero has chosen Need on it by then (rep.ts strangerNeed).
 */
export interface RollPlan {
  name: string;
  at: number;
  /** A ninja Needs whatever it is, fast. */
  ninja: boolean;
  /** Their class can use it: they Need when `u` falls under their Need chance. */
  usable: boolean;
  u: number;
  /** Not one of the hero's guild: the hero's rank weighs on their Need. */
  stranger: boolean;
  /** Their choice when they don't Need. */
  alt: 'greed' | 'pass';
  /** A generous one (the `generous` trait): they Pass on what the hero Needs and can use. */
  generous: boolean;
  /** A greedy one (the `greedy` trait): they Need whatever they can wear (`usable` then means that), upgrade or not, as often as their mastery lets them (planChoice). */
  greedy?: boolean;
  /** It is a real Need for them: an upgrade that suits them (player.ts mateNeeds). */
  real?: boolean;
}

export interface Roll {
  id: number;
  item: Item;
  t: number;
  dur: number;
  /** Choices by member name (the hero is "Toi"). */
  choices: Record<string, RollChoice>;
  plan: RollPlan[];
  done: boolean;
  /** How the hero's choice was made, when it was not a click. */
  auto: 'auto' | 'time' | null;
  winner: string | null;
  /** Remaining fade-out time once done; the roll is removed at 0. */
  fade: number;
  /** A raid's item (raid.ts raidItem): no dice, the guild's rule (DKP or the master looter) and the hero's call. */
  raid?: RaidLoot;
}

/** What each teammate will roll, and when (RollPlan). Ninjas always Need, fast. */
function planFor(g: Game, it: Item): RollPlan[] {
  const r = g.run!;
  const rng = r.rng;
  const N = L.npc;
  // Everyone at the roll: the hero's group and, in a ten-player dungeon, the other seats (a tenth of the loot each, as in Classic).
  return raidMates(r)
    .filter((m) => !m.me)
    .map((m) => {
      const base = { name: m.name, stranger: !m.guild, ninja: false, usable: false, u: 1, alt: 'pass' as const, generous: m.traits.includes('generous') };
      // A shirt or a tabard is never Needed, not even by a ninja: they Greed it or pass.
      if (isCosmetic(it)) return { ...base, usable: false, alt: rng.chance(N.greed) ? ('greed' as const) : ('pass' as const), at: rng.range(...N.otherMs) };
      if (m.traits.includes('ninja')) return { ...base, ninja: true, at: rng.range(...N.ninjaMs) };
      // A greedy one can Need anything their class can wear, a piece that is no use to their role too (never one they can't: the ninja's).
      const greedy = m.traits.includes('greedy');
      const real = mateNeeds(g, m, it);
      const usable = real || (greedy && !!it.slot && !mateHas(g, m, it) && canWear(it, g.content, m.cls, m.level ?? g.player.level, mateTalents(g, m)));
      const u = usable ? rng.next() : 1;
      const alt = rng.chance(N.greed) ? ('greed' as const) : ('pass' as const);
      return { ...base, usable, u, alt, at: usable ? rng.range(...N.needMs) : rng.range(...N.otherMs), ...(greedy ? { greedy, real } : {}) };
    });
}

/**
 * A teammate's choice, when their time comes: a stranger's Need chance follows the hero's rank (rep.ts strangerNeed). One
 * who won another of it meanwhile (a pack's two drops) no longer Needs it.
 */
function planChoice(g: Game, roll: Roll, pl: RollPlan): RollChoice {
  if (pl.ninja) return 'need';
  const m = g.run ? raidMates(g.run).find((x) => x.name === pl.name) : undefined;
  if (!pl.usable || (m && mateHas(g, m, roll.item))) return pl.alt;
  // A generous one leaves what the hero Needs to them.
  if (pl.generous && roll.choices[ME] === 'need' && usable(g, roll.item)) return 'pass';
  // A greedy one always Needs an upgrade; what they can wear but is none, only as often as they know no better: the less they play well
  // (mastery, 0..99), the more often (issue #4: a skilled one doesn't ninja even when greedy).
  if (pl.greedy) {
    if (pl.real || !m) return 'need';
    if (pl.u < 1 - mateMastery(g, m) / 100) return 'need';
    return pl.alt;
  }
  const chance = pl.stranger ? strangerNeed(g, roll.choices[ME] === 'need') : L.npc.needIfUsable;
  return pl.u < chance ? 'need' : pl.alt;
}

export function spawnRoll(g: Game, item: Item): void {
  g.rolls.push({ id: g.nextId(), item, t: 0, dur: L.rollMs, choices: {}, plan: planFor(g, item), done: false, auto: null, winner: null, fade: 0 });
}

const choiceLine = (name: string, c: RollChoice, it: Item): Seg[] =>
  c === 'pass' ? msg`${name} a passé pour : ${it}` : msg`${name} a choisi ${c === 'need' ? tr('Besoin') : tr('Cupidité')} pour : ${it}`;

export function changePatience(g: Game, delta: number, text: string | readonly Seg[] | null, reason = tr('abus de Besoin')): void {
  const r = g.run;
  if (!r) return;
  r.patience = clamp(r.patience + delta, 0, 100);
  g.touch('tracker');
  if (text) g.after(L.reactMs.patience, () => g.run === r && g.say([tr('[Groupe] '), ...(typeof text === 'string' ? [text] : text)], 'party'));
  if (r.patience < PAT.voteBelow && !r.voting) startVote(g, reason);
}

/**
 * The hero wants it: an upgrade, or, whatever its score, an item on their wishlist their class can use (a second ring)
 * or a piece of their Dungeon Set they don't have yet (the set is collected: sets.ts keptPiece). The roll policies Need
 * it, and a Need on it costs no patience for not being an upgrade.
 */
export const wanted = (g: Game, it: Item): boolean => !isCosmetic(it) && (isUp(g, it) || (usable(g, it) && (isWished(g, it) || lacksPiece(g, it))));

/**
 * What a Need on this item would cost the hero now (both 0 or negative): patience and reputation for an item their class
 * can't use or that is no upgrade (a wished one counts as one; a piece that only fills an empty slot is an upgrade, so it is free), and more patience once they won `tooManyAt` items in the
 * run. The roll frame shows it.
 */
export function needCost(g: Game, it: Item): { patience: number; rep: number } {
  let patience = 0;
  let rep = 0;
  if (!usable(g, it) && !wanted(g, it)) {
    patience += PAT.needUnusable;
    rep += L.rep.needUnusable;
  } else if (!wanted(g, it)) {
    patience += PAT.needNotUpgrade;
    rep += L.rep.needNotUpgrade;
  }
  if ((g.run?.lastWon ?? 0) >= PAT.tooManyAt) patience += PAT.needTooMany;
  return { patience, rep };
}

/**
 * What the roll policy picks for the hero (fair: Need an upgrade or a wished item; aggressive: Need anything the class
 * can use; else Greed).
 */
export function policyChoice(g: Game, it: Item, policy: RollPolicy): RollChoice {
  if (policy === 'aggressive') return usable(g, it) && !isCosmetic(it) ? 'need' : 'greed';
  return wanted(g, it) ? 'need' : 'greed';
}

/**
 * The hero's Need / Greed / Pass, with the social cost of greedy Needs. A Need that costs patience counts against the
 * group's bonus (R.abuses: no « Prime du groupe » at the end chest).
 */
export function choose(g: Game, rollId: number, c: RollChoice, auto: 'auto' | 'time' | null = null): void {
  const roll = g.rolls.find((x) => x.id === rollId);
  const R = g.run;
  if (!roll || !R || roll.done || roll.raid || roll.choices[ME]) return;
  const it = roll.item;
  const p = g.player;
  const b = g.content.barks;
  const cost = needCost(g, it);
  roll.choices[ME] = c;
  roll.auto = auto;
  g.say(
    auto === 'time'
      ? msg`Temps écoulé : tu as passé pour : ${it}`
      : c === 'pass'
        ? msg`Tu as passé pour : ${it}`
        : msg`Tu as choisi ${c === 'need' ? tr('Besoin') : tr('Cupidité')} pour : ${it}${auto ? tr(' (automatique)') : ''}`,
    'dim',
    'loot',
  );
  if (c !== 'need') return;
  let text: string | Seg[] | null = null;
  let reason = tr('abus de Besoin');
  const who = R.rng.pickOr(active(R).filter((m) => !m.me), null)?.name ?? tr('Quelqu’un');
  if (!usable(g, it) && !wanted(g, it)) {
    reason = 'ninja';
    text = itemInLine(fill(R.rng.pick(b.needUnusable), { who, cls: g.hero.clsName.toLowerCase() }), it);
  } else if (!wanted(g, it)) {
    text = fill(R.rng.pick(b.needNotUpgrade), { who });
  }
  if (cost.rep) p.rep = clamp(p.rep + cost.rep, 0, 100);
  if (R.lastWon >= PAT.tooManyAt) text = text ?? fill(b.needTooMany, { who, n: R.lastWon });
  if (cost.patience) {
    R.abuses++;
    changePatience(g, cost.patience, text, reason);
  }
  g.touch('hud');
}

/** Someone at the roll by name: the hero's group, or one of a ten-player dungeon's other seats. */
const seatOf = (r: Run, name: string): Mate | undefined => raidMates(r).find((m) => m.name === name);

function resolve(g: Game, roll: Roll): void {
  const R = g.run!;
  const rng = R.rng;
  const p = g.player;
  const b = g.content.barks;
  const it = roll.item;
  roll.done = true;
  roll.fade = L.fadeMs;
  const entries = Object.entries(roll.choices);
  const need = entries.filter((x) => x[1] === 'need');
  const greed = entries.filter((x) => x[1] === 'greed');
  const pool = need.length ? need : greed;
  const type = need.length ? tr('Besoin') : tr('Cupidité');
  if (!pool.length) {
    g.say(msg`Tout le monde a passé pour : ${it}`, 'faint', 'loot');
    return;
  }
  // The hero's rank adds to their own roll when a stranger rolls against them (« on te le laisse »).
  const rank = heroRank(g);
  const against = pool.some(([n]) => n !== ME && !seatOf(R, n)?.guild);
  const bonus = rank.roll && against && pool.some(([n]) => n === ME) ? rank.roll : 0;
  const results = pool.map(([n]) => ({ n, v: 1 + rng.int(100) + (n === ME ? bonus : 0) }));
  results.forEach((x) => g.say(msg`Jet de ${type} : ${x.v} pour ${it} par ${x.n === ME ? tr('toi') : x.n}${x.n === ME && bonus ? ` (+${bonus} ${rank.name})` : ''}`, 'roll', 'loot'));
  const w = results.reduce((a, c) => (c.v > a.v ? c : a));
  roll.winner = w.n;
  addLoot(g, it, w.n, `${type} ${w.v}`);
  if (w.n === ME) {
    g.say(msg`Tu remportes : ${it}`, 'gold', 'loot');
    stat(g, 'rollsWon');
    addBag(g, it);
    R.won.push(it);
    R.lastWon++;
    // Taking an item a guildmate needed costs loyalty.
    for (const [n] of need) {
      if (n === ME) continue;
      const m = seatOf(R, n);
      const gm = m?.guild && mateNeeds(g, m, it) ? g.member(n) : undefined;
      if (gm) {
        gm.loyalty = clamp(gm.loyalty + L.loyalty.tookNeeded, 0, 100);
        g.say(tr`[Guilde] ${n} : ${b.guildNeeded}`, 'guild', 'guild');
        g.touch('guild');
      }
    }
  } else {
    g.say(msg`${w.n} remporte : ${it}`, 'gold', 'loot');
    const wm = seatOf(R, w.n);
    // A guild member who wins on a Need wears it, when it is an upgrade for what they wear.
    const gm = need.length && wm?.guild && mateWants(g, wm, it) ? g.member(w.n) : undefined;
    if (gm) equipMember(g, gm, it);
    // Taking what doesn't suit them is a ninja's (a second one of their own isn't); a greedy one's Need on what they can wear is not.
    if (wm && !mateSuits(g, wm, it) && !(wm.traits.includes('greedy') && canWear(it, g.content, wm.cls, wm.level ?? g.player.level, mateTalents(g, wm))) && !isCosmetic(it)) {
      const others = active(R).filter((m) => !m.me && m !== wm);
      g.after(L.reactMs.ninja, () => {
        if (g.run !== R) return;
        if (others.length) {
          const line = itemInLine(fill(rng.pick(b.ninjaReactions), { cls: wm.cls.toLowerCase(), ninja: wm.name }), it);
          g.say([tr`[Groupe] ${rng.pick(others).name} : `, ...line], 'party');
        }
        g.say(tr`[Groupe] ${wm.name} : ${b.ninjaBrag}`, 'party');
        offerKick(g, wm, it);
      });
    }
  }
  // Leaving an item to someone who really needed it is noticed.
  const mine = roll.choices[ME];
  const legit = need.some(([n]) => {
    const m = seatOf(R, n);
    return n !== ME && !!m && mateNeeds(g, m, it);
  });
  if ((mine === 'greed' || mine === 'pass') && legit) {
    p.rep = clamp(p.rep + L.rep.fairPlay, 0, 100);
    for (const [n] of need) {
      const gm = g.member(n);
      if (gm) gm.loyalty = clamp(gm.loyalty + L.loyalty.leftNeeded, 0, 100);
    }
    const thanker = rng.chance(0.6) ? rng.pickOr(active(R).filter((m) => !m.me), null) : null;
    const thanks = thanker ? `${thanker.name} : ${rng.pick(b.thanks)}` : null;
    changePatience(g, mine === 'pass' ? PAT.leaveToPass : PAT.leaveToGreed, thanks);
  }
  // The winner has it now (after the checks above, which ask whether they wanted it): they won't Need another.
  const winner = w.n === ME ? undefined : seatOf(R, w.n);
  if (winner) mateGot(g, winner, it);
  // A ragequitter who Needed it and lost may leave (after every draw above: the stream holds without one).
  for (const [n] of need) {
    const m = n === ME || n === w.n ? undefined : seatOf(R, n);
    if (m && mateNeeds(g, m, it)) ragequit(g, m);
  }
  g.touch('hud');
}

export function rollsStep(g: Game, dt: number): void {
  const R = g.run;
  if (!R) return;
  const act = raidMates(R);
  for (const roll of g.rolls) {
    if (roll.done) continue;
    // A raid's item waits for the hero's call, not for dice.
    if (roll.raid) {
      raidRollStep(g, roll, dt);
      continue;
    }
    roll.t += dt;
    for (const pl of roll.plan) {
      if (!roll.choices[pl.name] && roll.t >= pl.at && act.some((x) => x.name === pl.name)) {
        const c = planChoice(g, roll, pl);
        roll.choices[pl.name] = c;
        g.say(choiceLine(pl.name, c, roll.item), 'faint', 'loot');
        // A greedy Need on what is no use to their role gives them away.
        if (pl.greedy && c === 'need') {
          const m = act.find((x) => x.name === pl.name);
          if (m && !mateNeeds(g, m, roll.item)) learnTag(g, m, 'greedy');
        }
        if (pl.generous && pl.usable && c === 'pass' && roll.choices[ME] === 'need') {
          const m = act.find((x) => x.name === pl.name);
          if (m && !m.known.includes('generous')) {
            know(g, m, 'generous');
            g.say(msg`[Groupe] ${pl.name} : « Prends-le, ${roll.item} te va mieux. » (${g.content.traits.generous})`, 'party');
          }
        }
      }
    }
    const policy = g.settings.rollPolicy;
    if (policy !== 'manual' && !roll.choices[ME] && roll.t > L.autoRollMs) choose(g, roll.id, policyChoice(g, roll.item, policy), 'auto');
    if (roll.t >= roll.dur && !roll.choices[ME]) {
      g.emit({ type: 'rollLapsed' });
      choose(g, roll.id, 'pass', 'time');
    }
    // (A teammate who joined after the roll was opened is not in its plan: they have no say in it.)
    if (act.every((m) => roll.choices[m.name] || (!m.me && !roll.plan.some((pl) => pl.name === m.name)))) resolve(g, roll);
  }
  if (g.rolls.some((x) => x.done)) {
    g.rolls = g.rolls.filter((x) => !x.done || (x.fade -= dt) > 0);
  }
}

/* ---------- kicks ---------- */

function offerKick(g: Game, mate: Mate, item: Item): void {
  if (!g.run || mate.gone) return;
  g.run.kickOffer = { mate, item };
  g.touch('pops');
}

/** The group runs out of patience and votes on the hero. */
function startVote(g: Game, reason: string): void {
  const R = g.run!;
  R.voting = true;
  R.voteReason = reason;
  const others = active(R).filter((m) => !m.me);
  // Strangers are twice as likely to start it.
  const who = R.rng.pickOr(others.filter((m) => !m.guild).concat(others), null);
  g.after(L.vote.startMs, () => {
    if (g.run !== R || R.mode === 'over' || !who) {
      R.voting = false;
      return;
    }
    g.say(tr`${who.name} a lancé un vote pour t’exclure. Raison : ${reason}.`, 'red');
    g.after(L.vote.resolveMs, () => {
      R.voting = false;
      if (g.run !== R || R.mode === 'over' || who.gone) return;
      // Each member present judges for themselves, as on a vote the hero calls (group-kick.ts): the reason is a Need on what the hero's class can't use.
      const t = castVotes(g, R, who, R.mates.find((m) => m.me)!, reason === 'ninja');
      if (t.passed) kicked(g, t);
      else {
        g.say(tr`Le vote a échoué ${tallyText(t)}. Dernier avertissement.`, 'orange');
        R.patience = clamp(R.patience + PAT.voteFailBonus, 0, 100);
        g.touch('tracker');
      }
    });
  });
}

/**
 * The group voted the hero out: the reputation's price, the deserter debuff, and the guild's members there saw it, each
 * losing loot.loyalty.kicked of their loyalty (one line in the guild's chat).
 */
function kicked(g: Game, t: Tally): void {
  const R = g.run!;
  const p = g.player;
  R.mode = 'over';
  p.rep = clamp(p.rep + L.rep.kicked, 0, 100);
  p.deserterMs = CONFIG.queue.deserterMs;
  g.rolls = [];
  R.kickOffer = null;
  g.say(tr`Tu as été exclu${g.hero.gender === 'f' ? 'e' : ''} du groupe ${tallyText(t)}.`, 'red');
  const saw = raidMates(R).flatMap((m) => {
    const gm = m.guild ? g.member(m.name) : undefined;
    return gm ? [gm] : [];
  });
  for (const gm of saw) gm.loyalty = clamp(gm.loyalty + L.loyalty.kicked, 0, 100);
  if (saw.length) {
    const e = g.hero.gender === 'f' ? 'e' : '';
    g.say(tr`[Guilde] ${saw.map((m) => m.name).join(', ')} : −${Math.abs(L.loyalty.kicked)} de loyauté (exclu${e} sous ${saw.length > 1 ? tr('leurs') : tr('ses')} yeux).`, 'guild', 'guild');
    g.touch('guild');
  }
  R.summary = 'kick';
  g.emit({ type: 'summary', kind: 'kick', dungeon: R.dungeon.name, wipes: R.wipes });
  g.touch('pops', 'save', 'hud');
}
