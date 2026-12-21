import type { CraftSkillId, ProfessionId } from '../content/types.ts';
import type { Command } from './commands.ts';
import { CONFIG } from './config.ts';
import { Game, type GameInit, type JournalEntry } from './game.ts';
import { attuneBlock, doorOf } from './attunement.ts';
import { bagBlock, merchantBags } from './bags.ts';
import { admissionMastery, auditBlock, charterBlock, placeBlock, recruitBlock, renownAdmits, rosterSize, tierBlock, trainBlock, trainPrice } from './guild.ts';
import { courtBar, talkBlock } from './rivals.ts';
import { mountBlock, mountPrice } from './mount.ts';
import { emissaryFood, emissaryFoodBlock } from './goods.ts';
import { itemCount } from './player.ts';
import { mourning } from './zone.ts';
import { answerWell } from './zone/moments.ts';
import { factionOfZone } from './reputation.ts';
import { sellingHere, takingHere } from './emissary.ts';
import { markBlock, markHeld, rankBlock, rankOffers, turnInOffers } from './quartermaster.ts';
import { turnInBlock, turnInHeld, turnInsOf } from './turnin.ts';
import { canMake, craftLearnBlock, craftsOf, knownRecipes, learnRecipeBlock, shadeOf, skillUpChance, specBlock, trainable, trainRecipeBlock, craftDef } from './crafting.ts';
import { learnBlock } from './professions.ts';
import { bgQueueBlock } from './bg/queue.ts';
import { inQueue, type QueueRequest } from './queue.ts';
import { gameWeek, lockedOut, nextRaid, raidBlock } from './raid.ts';
import { recruitable } from './run.ts';
import { gameWish, ownedOf } from './sets.ts';
import { poisonsDef } from './poisons.ts';
import { masteryKnown, masteryOf, pvpMasteryOf } from './mastery.ts';
import { buildCount, buildPoints, canLearn, learnTalentsBlock, pointsAt } from './talents.ts';
import { takeBlock } from './quest-items.ts';
import { rareLeftAll } from './rares.ts';
import { spawnLeftAll } from './spawn-state.ts';
import type { ContactSave, GuildMember, Mate, Player, RollPolicy, Trait } from './types.ts';
import { SLOTS } from './types.ts';

/*
 * Running the game without a screen: tests, the balance script, and later
 * offline catch-up and server-side run validation all go through here.
 */

export interface PilotOptions {
  /** Queue again whenever the hero is idle in the zone. */
  queue?: QueueRequest | null;
  /** Queue for this battleground whenever the hero is on the road, of its level, not queued and not a deserter (sim/bg/queue.ts). Off by default. */
  bg?: { id: string };
  /** Accept zone invitations (and try to recruit partners who leave). */
  acceptInvites?: boolean;
  /** Recruit every eligible stranger at the end of a run. */
  recruit?: boolean;
  /**
   * At each dungeon summary, invite every applicant and every contact the guild's renown admits (the `inviteContact` command), while the
   * roster has room; and train the member of the lowest mastery whenever the gold allows (the `trainMember` command), keeping `reserve`
   * copper. Off by default.
   */
  invitations?: boolean;
  train?: { reserve: number } | boolean;
  /** Vote to kick ninjas when offered. */
  kickNinjas?: boolean;
  /**
   * Once the hero outlevels their zone, travel to the one that suits them: turns on the game's own option,
   * « Voyager automatiquement vers la meilleure zone » (settings.autoTravel), with its command.
   */
  travel?: boolean;
  /** At the innkeeper's, when the window opens: let it run out its timer (the idle player, by default) or leave at once. */
  shop?: 'wait' | 'close';
  /**
   * The game's own « Jets automatiques » (settings.rollPolicy), set with its command when it differs: 'fair' Needs the
   * upgrades, 'aggressive' anything the class can use. Without it, the rolls the hero doesn't make pass when they time out.
   */
  rolls?: RollPolicy;
  /**
   * At the Town's registrar, whenever its window is open: buy the charter as soon as five recruits and the gold are
   * there, the next place as soon as it is affordable, the next roster tier once the roster is full and the gold is there.
   */
  guild?: boolean;
  /**
   * The Dungeon Set on the wishlist: every kept piece of the hero's set that drops somewhere, then every complement
   * (sets.ts gameWish), not owned yet, is wished while the list has room, and « Préférer ma liste de souhaits » is turned on (the endgame at 60).
   */
  wishSet?: boolean;
  /**
   * At the Town's stables, whenever its window is open: buy the next mount as soon as the level allows it and the gold
   * pays for it with `reserve` copper left over (what the guild's first purchases will want).
   */
  mounts?: { reserve: number };
  /** At the Town's goods vendor, whenever its window is open: buy the bag that adds the most cells, as soon as the gold pays for it. */
  bags?: boolean;
  /**
   * The weekly raid: start it (`id`, else raid.ts nextRaid) whenever the hero is in the zone, out of the queue, and it
   * can be started this week; the week is the game time over `weekMs` (CONFIG.raid.weekMs by default: the balance
   * script runs several weeks with a shorter one).
   */
  raid?: { id?: string; weekMs?: number };
  /** The honor week: send `week` with the game time over `weekMs` (CONFIG.raid.weekMs by default) whenever it differs from the saved one. Off by default (the climb); the offline pilot never sets it. */
  week?: { weekMs?: number };
  /**
   * At the faction's emissary, whenever the Town window is open: buy the raids' attunements (CONFIG.reputation.attune) as soon as the standing
   * and the gold allow. Without it a raid behind a door is skipped silently (raidBlock refuses), and so is the `raid` option for it.
   */
  attune?: boolean;
  /**
   * The loot window (sim/loot-window.ts): `wait` lets it run out its time, the player's « Ramassage » rule taking what
   * is left (the idle player, by default: the balance script's pace); `take` sends « Tout ramasser » the tick it opens
   * (the attentive player, who never waits at a corpse).
   */
  loot?: 'wait' | 'take';
  /**
   * The quest giver's frames (zone.ts): `wait` lets each run out its time (the idle player, by default: the balance
   * script's pace); `now` sends « Accepter » or « Terminer la quête » the tick the frame is there.
   */
  quests?: 'wait' | 'now';
  /**
   * The road moments (sim/zone/moments.ts, #482): by default the pilot takes each frame's cautious default the tick it opens (the idle player and the absence);
   * `well` answers by the frame's own numbers (`answerWell`), the balance's second bot, to measure what an answering player gains.
   */
  moments?: 'well';
  /**
   * At the Town's profession trainer, whenever its window is open: learn each of these (then its next ranks, as the skill and
   * the gold allow), one a tick.
   */
  professions?: ProfessionId[];
  /**
   * The crafts (sim/crafting.ts), off by default: at the Town, with the window open, learn each of these crafts and their ranks as the skill and the gold allow, the
   * trainer's recipes, a specialization when one is offered, and queue the most useful cast the bags can make (the highest chance of a skill point). A recipe item in
   * the bags is learned wherever the hero is. Smelting comes with Mining (the `professions` option).
   */
  crafts?: CraftSkillId[];
  /**
   * The timed buffs (sim/buffs.ts), off by default: the pilot leaves « Boire les élixirs en donjon » on (and keeps what it carries from the nightly sale),
   * and at the faction's emissary, with the Town window open, buys a lot of each food (Blessed Sunfruit, Juice) it has none of. Without it the pilot turns that
   * setting off at its first move, so a hero plays as before consumables existed (the balance script's baseline).
   */
  buffs?: boolean;
  /**
   * The repeatable turn-ins (sim/turnin.ts), off by default: at the zone faction's emissary, with the Town window open, hand in everything the bags hold of the
   * first turn-in the standing allows (the `turnIn` command, one a tick, the whole stack). Without it a hero keeps its materials and its standing as before.
   */
  turnIns?: boolean;
  /**
   * The PvP quartermaster (sim/quartermaster.ts), off by default: with the Town window open, hands in every Marks' quest the bags can pay (the whole of the Marks held) and buys each
   * rank good that is an upgrade and affordable (one a tick). Without it the hero keeps his Marks and his gold as before.
   */
  quartermaster?: boolean;
  /** Away (the offline catch-up): nothing crafts, so a window opened for the queue is closed the tick it is open (a journaled `closeShop`). */
  away?: boolean;
  /**
   * The talents (sim/talents.ts), on by default: whenever the hero has points to spend and is out of a fight, the next points of a build of
   * their class and role (`classes.<cls>.hero.builds`, the variant `build`), the ones they do not hold, go in one `learnTalents` command.
   * Nothing for a class and role with no build, nor in a world without talent trees. `false`: the points wait (the offline catch-up, where
   * nobody is there to spend them).
   */
  talents?: boolean;
  /**
   * The build variant the talents option follows (a class with fewer wraps round). Default: the variant the hero is already on (the first
   * whose points begin with what they hold), the first for a hero who holds nothing.
   */
  build?: number;
  /**
   * The balance report's probes (tools/balance): every stranger of the queue and of the run (not the hero or a member) plays at
   * this mastery, and/or carries exactly these tags (their mastery then follows the tags, unless `strangerMastery` is given), set before
   * each tick. Off by default: the game never does it.
   */
  strangerMastery?: number;
  strangerTraits?: Trait[];
}

/** The strangers of the queue and the run: neither the hero, a pet nor a member (balance probes: strangerMastery, strangerTraits). */
function forceStrangers(g: Game, mastery: number | undefined, traits: Trait[] | undefined): void {
  const set = (m: Mate | null | undefined): void => {
    if (!m || m.me || m.pet || m.guild || m.comp) return;
    if (traits) {
      m.traits = [...traits];
      m.mastery = masteryOf(m.name, m.traits);
    }
    if (mastery !== undefined) m.mastery = mastery;
  };
  for (const s of g.queue?.slots ?? []) set(s.who);
  for (const m of g.run?.mates ?? []) set(m);
  for (const m of g.run?.raid?.others ?? g.run?.others ?? []) set(m);
}

/**
 * The first turn-in the quartermaster the hero stands at takes now (the turn-ins option): the whole of what the bags hold of it, one a tick. The pilot never gives the order to a
 * quartermaster's outpost (#516): it hands in where its nights are, as it always did; a player's trip is the player's.
 */
function turnInPilot(g: Game, send: (c: Command) => unknown): void {
  for (const f of takingHere(g)) {
    for (const t of turnInsOf(g, f.id)) {
      if (turnInBlock(g, t.id)) continue;
      send({ type: 'turnIn', id: t.id, n: turnInHeld(g, t) });
      return;
    }
  }
}

/** The quartermaster's move this tick (the quartermaster option): a Marks' quest the bags can pay, else the first rank good that is an upgrade and affordable. */
function quartermasterPilot(g: Game, send: (c: Command) => unknown): void {
  const turn = turnInOffers(g).find((t) => !markBlock(g, t.id));
  if (turn) return void send({ type: 'markTurnIn', id: turn.id, n: markHeld(g, turn) });
  const buy = rankOffers(g).find((r) => !rankBlock(g, r.good.item));
  if (buy) send({ type: 'buyRank', item: buy.good.item });
}

/** The profession trainer's lesson the pilot takes now (professions option): the first of its list the hero can learn or rank up. */
function professionTrainer(g: Game, list: readonly ProfessionId[], send: (c: Command) => unknown): void {
  if (!g.zone.shop) return;
  for (const prof of list) {
    if (!learnBlock(g, prof)) {
      send({ type: 'learnProfession', prof });
      return;
    }
  }
}

/** The crafter's move this tick (crafts option): a recipe item learned, then at the Town a craft or a rank, a trainer's recipe, a specialization, or the next cast queued. */
function crafter(g: Game, list: readonly CraftSkillId[], send: (c: Command) => unknown): void {
  g.player.bag.forEach((_, bagIndex) => {
    if (!learnRecipeBlock(g, bagIndex)) send({ type: 'learnRecipe', bagIndex });
  });
  if (!g.zone.shop) return;
  for (const craft of list) {
    if (!craftLearnBlock(g, craft)) return void send({ type: 'learnCraft', craft });
  }
  for (const craft of craftsOf(g)) {
    for (const r of trainable(g, craft)) if (!trainRecipeBlock(g, r.id)) return void send({ type: 'trainRecipe', recipe: r.id });
    for (const sp of craftDef(g.content, craft).specs) if (craft !== 'smelting' && !specBlock(g, craft as CraftSkillId, sp.spell)) return void send({ type: 'craftSpec', craft: craft as CraftSkillId, spell: sp.spell });
  }
  if (g.player.craftQueue.length || g.craftCast) return;
  let best: { id: string; n: number; chance: number } | null = null;
  for (const craft of craftsOf(g)) {
    for (const r of knownRecipes(g, craft)) {
      const n = canMake(g, r);
      const chance = skillUpChance(shadeOf(g, r));
      if (n > 0 && r.product && !g.player.craftCds[r.id] && (!best || chance > best.chance)) best = { id: r.id, n: Math.min(n, 50), chance };
    }
  }
  if (best && best.chance > 0) send({ type: 'craft', recipe: best.id, n: best.n });
}

/** The stables' purchase the pilot makes now (mounts option): the epic mount first, then the first one. */
function stables(g: Game, reserve: number, send: (c: Command) => unknown): void {
  if (!g.zone.shop) return;
  for (const tier of [2, 1] as const) {
    if (!mountBlock(g, tier) && g.player.gold >= mountPrice(g, tier) + reserve) {
      send({ type: 'buyMount', tier });
      return;
    }
  }
}

/** The goods vendor's purchase the pilot makes now (bags option): the biggest bag the hero can pay and would wear. */
function merchant(g: Game, send: (c: Command) => unknown): void {
  if (!g.zone.shop) return;
  const best = merchantBags(g).filter((b) => !bagBlock(g, b.id)).reduce<string | null>((a, b) => (!a || b.item.slots! > g.content.items[a].slots! ? b.id : a), null);
  if (best) send({ type: 'buyBag', item: best });
}

/** The pilot's wishes (wishSet option): the hero's kept set pieces that drop somewhere, then the complements, not owned yet, while the list has room. */
function wishSet(g: Game, send: (c: Command) => unknown): void {
  if (!g.settings.wishFirst) send({ type: 'setWishFirst', on: true });
  const w = gameWish(g);
  const p = g.player;
  const have = ownedOf(p, [...w.kept.map((x) => x.item), ...w.extras.map((x) => x.item)]);
  const ids = [...w.kept.filter((pc) => pc.from.length).map((pc) => pc.item), ...w.extras.map((x) => x.item)];
  for (const id of ids) {
    if (p.wishlist.length >= CONFIG.wishlist.max) break;
    if (!have.has(id) && !p.wishlist.includes(id)) send({ type: 'wish', item: id });
  }
}

/** The registrar's purchases the pilot makes now (guild option): at most one of each a tick. */
function registrar(g: Game, send: (c: Command) => unknown): void {
  if (!g.zone.shop) return;
  if (!g.player.guild.founded) {
    if (!charterBlock(g)) send({ type: 'charter', weekId: gameWeek(g.time) });
    return;
  }
  if (!placeBlock(g)) send({ type: 'buyPlace' });
  if (g.members.length >= rosterSize(g) && !tierBlock(g)) send({ type: 'buyTier' });
}

/** The invitations option: every applicant, then every contact the renown admits, while the roster has room. */
function inviteContacts(g: Game, send: (c: Command) => unknown): void {
  const gd = g.player.guild;
  for (const c of [...gd.applicants, ...gd.contacts.filter((x) => renownAdmits(g, admissionMastery(g, masteryOf(x.name, x.traits), pvpMasteryOf(x.name))))]) {
    if (recruitBlock(g)) return;
    send({ type: 'inviteContact', name: c.name });
  }
}

/** The train option's first half: keeps the evaluation slots filled with the members whose mastery isn't known yet, the companion first. */
function evaluate(g: Game, send: (c: Command) => unknown): void {
  const todo = g.members
    .filter((m) => !m.audit && !masteryKnown(m))
    .sort((a, b) => Number(b.name === g.player.companion) - Number(a.name === g.player.companion));
  for (const m of todo) {
    if (auditBlock(g, m.name)) break;
    send({ type: 'toggleAudit', name: m.name });
  }
}

/** The train option: the member of the lowest mastery who can be sent, when the gold pays for it with `reserve` copper left. */
function trainLowest(g: Game, reserve: number, send: (c: Command) => unknown): void {
  const ready = g.members
    .filter((m) => !trainBlock(g, m.name) && g.player.gold >= trainPrice(g, m) + reserve)
    .sort((a, b) => (a.mastery ?? masteryOf(a.name, a.traits)) - (b.mastery ?? masteryOf(b.name, b.traits)));
  if (ready.length) send({ type: 'trainMember', name: ready[0].name });
}

/** The buffs option at the emissary's: a lot of each food the standing allows and the hero carries none of. */
function foodBuyer(g: Game, send: (c: Command) => unknown): void {
  for (const f of sellingHere(g)) for (const x of emissaryFood(g, f.id)) if (itemCount(g.player, x.good.item) === 0 && !emissaryFoodBlock(g, x.good.item)) send({ type: 'buyFood', item: x.good.item, n: 1 });
}

/**
 * The talents option: the points of variant 0 of the build the hero has not spent yet, as many as they have free and as the rules allow now, in the
 * build's order (a build that disagrees with what the hero holds stops at the first point that is not legal).
 */
function talentPilot(g: Game, send: (c: Command) => unknown, variant?: number): void {
  const p = g.player;
  // The picks are a function of the class, role, level, talents and variant alone: when they were none for these, they still are
  // (asked again on every tick, they cost the balance climb 7 to 11 % of its time, issue #170). The talents are a new object at
  // every change (talents.ts), so the object itself stands for them.
  const last = noPicks.get(g);
  if (last && last.talents === p.talents && last.level === p.level && last.cls === p.cls && last.role === g.hero.role && last.variant === variant) return;
  const none = (): void => void noPicks.set(g, { talents: p.talents, level: p.level, cls: p.cls, role: g.hero.role, variant });
  const free = pointsAt(g.content, p.level) - Object.values(p.talents).reduce((n, r) => n + r, 0);
  if (free <= 0) return none();
  const want = buildPoints(g.content, p.cls, g.hero.role, variant ?? heldVariant(g));
  if (!want.length) return none();
  const have = { ...p.talents };
  const left = new Map<number, number>();
  const picks: number[] = [];
  for (const id of want.slice(0, pointsAt(g.content, p.level))) {
    left.set(id, (left.get(id) ?? 0) + 1);
    if (left.get(id)! <= (p.talents[id] ?? 0)) continue;
    if (picks.length >= free || canLearn(g.content, p.cls, p.level, have, id)) break;
    picks.push(id);
    have[id] = (have[id] ?? 0) + 1;
  }
  if (!picks.length) none();
  else if (!learnTalentsBlock(g, picks)) send({ type: 'learnTalents', picks });
}

/** The talents pilot's last state with nothing to pick, by game (talentPilot). */
const noPicks = new WeakMap<Game, { talents: Player['talents']; level: number; cls: string; role: string; variant: number | undefined }>();

/** The variant the hero's points are on: the first whose list begins with exactly what they hold (0 for none, and for a hero who holds nothing). */
function heldVariant(g: Game): number {
  const p = g.player;
  const n = Object.values(p.talents).reduce((a, r) => a + r, 0);
  if (!n) return 0;
  const count = buildCount(g.content, p.cls, g.hero.role);
  for (let v = 0; v < count; v++) {
    const head: Record<number, number> = {};
    for (const id of buildPoints(g.content, p.cls, g.hero.role, v).slice(0, n)) head[id] = (head[id] ?? 0) + 1;
    if (Object.keys(head).length === Object.keys(p.talents).length && Object.entries(head).every(([id, r]) => p.talents[Number(id)] === r)) return v;
  }
  return 0;
}

/**
 * Spends the hero's free points along a build now, as the pilot's talents option would at its next tick: a hero made at a level for a
 * measure (the balance report's) holds their talents before the first probe reads them.
 */
export function spendBuild(g: Game, variant?: number): void {
  talentPilot(g, (c) => g.dispatch(c), variant);
}

/** Makes the decisions an idle player would. Call once per tick. */
export function autopilot(g: Game, o: PilotOptions = {}): void {
  const send = (c: Command) => g.dispatch(c);
  // Nobody clicks the popup: away, headless and balance games release the spirit at once (journaled, so a replay holds).
  if (mourning(g)?.kind === 'release') send({ type: 'releaseSpirit' });
  // The consumables are the pilot's only when asked (buffs option): else the hero plays as before them, nothing kept, nothing drunk.
  if (!o.buffs && g.player.autoBuffs) send({ type: 'setAutoBuffs', on: false });
  // The turn-ins option keeps the materials of its faction, as a player who farms it would (the list is the game's own opt-in).
  if (o.turnIns && g.mode === 'zone') {
    const f = factionOfZone(g);
    if (f && !g.player.keepFor.includes(f.id)) send({ type: 'keepFor', faction: f.id, on: true });
  }
  if (o.strangerMastery !== undefined || o.strangerTraits) forceStrangers(g, o.strangerMastery, o.strangerTraits);
  if (o.loot === 'take' && g.loot && !g.loot.held) send({ type: 'lootAll' });
  if (o.rolls && g.settings.rollPolicy !== o.rolls) send({ type: 'setRollPolicy', policy: o.rolls });
  const q = g.queue;
  if (q?.phase === 'prop' && !q.meReady) send({ type: 'acceptProposal' });
  if (q?.phase === 'go') send({ type: 'enterDungeon' });
  if (g.bgQueue?.phase === 'prop' && !g.bgQueue.accepted) send({ type: 'bgAccept' });

  const r = g.run;
  if (r?.kickOffer) send({ type: o.kickNinjas === false ? 'dismissKick' : 'voteKick' });
  if (r?.summary) {
    if (o.recruit && r.summary === 'done') {
      for (const m of recruitable(r)) if (!recruitBlock(g) && !r.recruits[m.name] && !m.rivalGuild) send({ type: 'recruitMate', name: m.name });
    }
    if (o.invitations) inviteContacts(g, send);
    send({ type: 'backToZone' });
  }
  // A courted member is talked to whenever it is worth it (the offline pilot too), whatever the shop says.
  const court = g.player.guild.courtship;
  if (court && !court.talked) {
    const cm = g.member(court.name);
    if (cm && cm.loyalty < courtBar(cm) && cm.loyalty + CONFIG.rivals.poach.talkLoyalty >= courtBar(cm) && !talkBlock(g)) send({ type: 'talkCourted' });
  }
  // A trial is titularised at once (the guild's renown counts only the titularised), and never rejected.
  for (const m of g.members) if (m.trial) send({ type: 'titularise', name: m.name });
  if (o.talents !== false) talentPilot(g, send, o.build);
  if (o.train && g.mode === 'zone') evaluate(g, send);
  if (o.train && g.mode === 'zone') trainLowest(g, typeof o.train === 'object' ? o.train.reserve : 0, send);

  if (o.wishSet && g.mode === 'zone' && !g.queue) wishSet(g, send);
  if (g.mode === 'zone') {
    const ev = g.zone.phase === 'event' ? g.zone.event?.kind : undefined;
    // (The pilot never destroys an item: a quest the bag or the purse can't take is left to run out and be put off, quest-items.ts.)
    const offered = ev === 'offer' ? g.zone.event?.plan : undefined;
    if (o.quests === 'now' && offered && !takeBlock(g, offered.def)) send({ type: 'acceptQuest' });
    if (o.quests === 'now' && ev === 'turnin') send({ type: 'completeQuest' });
    const moment = g.zone.moment;
    if (moment && moment.waitUntil === undefined) send({ type: 'roadChoice', id: moment.id, pick: o.moments === 'well' ? answerWell(g, moment) : moment.defaultPick });
    if (g.zone.invite) send({ type: o.acceptInvites ? 'acceptInvite' : 'declineInvite' });
    if (g.zone.offer) send({ type: o.acceptInvites && !recruitBlock(g) ? 'recruitOffer' : 'dismissOffer' });
    if (o.guild) registrar(g, send);
    if (o.mounts) stables(g, o.mounts.reserve, send);
    if (o.bags) merchant(g, send);
    if (o.attune && g.zone.shop) {
      for (const raid of g.content.raids) if (doorOf(raid.id) && !attuneBlock(g, raid.id)) send({ type: 'buyAttunement', raidId: raid.id });
    }
    if (o.buffs && g.zone.shop) foodBuyer(g, send);
    if (o.professions) professionTrainer(g, o.professions, send);
    if (o.crafts) crafter(g, o.crafts, send);
    if (o.turnIns && g.zone.shop) turnInPilot(g, send);
    if (o.quartermaster && g.zone.shop) quartermasterPilot(g, send);
    if (o.away && g.zone.shop && g.player.craftQueue.length) send({ type: 'closeShop' });
    if (g.zone.shop && o.shop === 'close') send({ type: 'closeShop' });
    if (o.week) {
      const wk = gameWeek(g.time, o.week.weekMs);
      if (wk !== g.player.honor.week) send({ type: 'week', weekId: wk });
    }
    if (o.raid && !g.queue) {
      const wk = gameWeek(g.time, o.raid.weekMs);
      const raid = o.raid.id ? g.content.raids.find((x) => x.id === o.raid!.id) : nextRaid(g, wk);
      if (raid && !lockedOut(g, raid, wk) && !raidBlock(g, raid, wk)) send({ type: 'startRaid', raidId: raid.id, weekId: wk });
    }
    if (o.queue && g.mode === 'zone' && !inQueue(g) && !g.queue && g.player.deserterMs <= 0) send({ type: 'startQueue', ...o.queue });
    if (o.bg && !bgQueueBlock(g, o.bg.id)) send({ type: 'bgQueue', bg: o.bg.id });
    if (o.travel && !g.settings.autoTravel) send({ type: 'setAutoTravel', on: true });
  }
}

/** Steps `ms` of game time, piloting before each tick. Returns the game for chaining. */
export function simulate(g: Game, ms: number, pilot?: PilotOptions | null): Game {
  const ticks = Math.round(ms / CONFIG.tickMs);
  for (let i = 0; i < ticks; i++) {
    if (pilot) autopilot(g, pilot);
    g.step(CONFIG.tickMs);
  }
  return g;
}

/** Rebuilds a game from its seed and journal, up to `ticks`. */
export function replay(init: GameInit, journal: readonly JournalEntry[], ticks: number): Game {
  const g = new Game(init);
  let j = 0;
  for (let t = 0; t < ticks; t++) {
    while (j < journal.length && journal[j].tick === g.tick) g.dispatch(journal[j++].cmd);
    g.step(CONFIG.tickMs);
  }
  return g;
}

/** A compact, comparable view of the state (for determinism checks). */
/** A member's gear as the fingerprint reads it: the ids by slot, in the slots' order. */
const gearKey = (gear: GuildMember['gear']): string => SLOTS.map((s) => gear?.[s] ?? '').join(',');

/** A person's mastery, tags seen and training as the fingerprint reads them. */
const memberExtras = (m: GuildMember): string => `${m.mastery}:${(m.known ?? []).join('+')}:${m.train ? `${m.train.left}/${m.train.gain}` : ''}:${m.trial ? 't' : ''}${m.audit ? 'a' : ''}${m.insight ?? 0}`;
/** A contact or an applicant as the fingerprint reads them. */
const contactKey = (c: ContactSave): string => `${c.name}:${c.cls}:${c.role}:${c.level}:${c.traits.join('+')}:${c.known.join('+')}:${c.aff ?? ''}:${c.bosses ?? ''}:${c.why ?? ''}`;

export function fingerprint(g: Game): string {
  const p = g.player;
  return JSON.stringify({
    hero: [p.name, p.race, p.gender, p.cls],
    t: g.time,
    mode: g.mode,
    lvl: p.level,
    xp: p.xp.toFixed(6),
    gold: p.gold,
    rep: p.rep.toFixed(3),
    runs: p.runs,
    bag: p.bag.map((i) => `${i.name}×${i.count ?? 1}${i.enchant ? `:${i.enchant}` : ''}`),
    bags: p.bags.map((b) => b && `${b.name}:${b.slots}`),
    eq: Object.values(p.equipment).map((i) => i && `${i.name}:${i.dur ?? 1}${i.enchant ? `:${i.enchant}` : ''}`),
    // The battleground: the deserter's wait, the queue and the match (only when there is one: the others' fingerprint is what it was).
    ...(p.bg.deserterMs || g.bgQueue || g.match ? { bg: [p.bg.deserterMs, g.bgQueue && [g.bgQueue.bg, g.bgQueue.left, g.bgQueue.phase, g.bgQueue.accepted], g.match && [g.match.time, g.match.score, g.match.winner, Object.entries(g.match.bases).map(([k, b]) => `${k}:${b.holder}:${b.assault}:${Math.round(b.left)}`), g.match.players.map((x) => `${x.place}:${x.state}:${Math.round(x.hp)}:${x.kills}:${x.deaths}:${x.feats[0]}:${x.feats[1]}`), g.rng.bg.state, ...(g.match.npcs.length ? [g.match.npcs.map((n) => `${n.id}:${n.place}:${n.dead ? 'x' : Math.round(n.hp)}`)] : []), ...(g.match.flags ? [(['alliance', 'horde'] as const).map((sd) => { const f = g.match!.flags![sd]; return `${f.state}:${f.carrier}:${f.place}:${Math.round(f.left)}`; })] : [])]] } : {}),
    guild: [p.guild.name, p.guild.founded, p.guild.tier, p.guild.places, g.zone.registrar.join(','), ...(p.guild.foundedWeek ? [p.guild.foundedWeek] : []), ...(p.guild.founded ? [p.guild.poachIn, p.guild.courtship] : [])],
    members: p.guild.members.map((m) => `${m.name}:${m.loyalty}:${m.online}:${m.level}:${m.xp}:${m.gs}:${gearKey(m.gear)}:${m.traits.join('+')}:${m.dkp}:${m.pace}:${m.busy?.until ?? ''}:${memberExtras(m)}`),
    // The mastery of the hero, and the guild's renown, contacts and applicants (with the clock to the next).
    // The members' crafts, recipes and cooldowns (only when a member has one: the others' fingerprint is what it was).
    ...(p.guild.members.some((m) => m.crafts || m.recipes || m.craftCds) ? { memberCrafts: p.guild.members.map((m) => [m.crafts, m.recipes, m.craftCds]) } : {}),
    mastery: [p.mastery, p.guild.renown, p.guild.contacts.map(contactKey), p.guild.applicants.map(contactKey), p.guild.applicantsIn],
    // The guild's own clocks: the next own run, the next own-XP tick.
    guildClocks: [g.guildRunIn, g.guildRunIdle, g.guildXpIn],
    companion: p.companion,
    road: [p.supplies, p.restock, p.supplyLevel, p.supplyPick, p.potionCd, g.zone.meal.food.left.toFixed(2), g.zone.meal.drink.left.toFixed(2), p.hearthWhenOut, p.hearthWhenFull, g.zone.hearth, g.zone.shop?.t, g.zone.shopDone, g.zone.spent],
    forge: [p.autoRepair, g.zone.repaired],
    // The spells known, the rotation bar (the settings above hold autoTrain), and the fight on the engine under way: its stream and the party's life.
    spells: [p.spells, p.bar, p.formBars],
    // The posture picked, the one in effect, the cast waiting or under way, the cooldowns out of fights.
    posture: [p.posture, p.totems, g.zone.posture, g.zone.demonGone, g.group.filter((m) => m.demonGone).map((m) => m.name), g.zone.cast && [g.zone.cast.line, g.zone.cast.why, g.zone.cast.ms, g.zone.cast.chain, g.zone.cast.who?.name, g.zone.cast.hand], p.spellCds, ...(poisonsDef(g.content, p.cls) ? [p.poisons, g.zone.poisons] : [])],
    combat: g.zone.fight && g.zone.phase !== 'wait' ? [g.zone.fight.combat.rng.state, g.zone.fight.combat.now, [...g.zone.fight.combat.party].map((u) => `${u.id}:${u.hp.toFixed(1)}`)] : null,
    settings: g.settings,
    wishlist: p.wishlist,
    // The zones' reputation factions and their goods, and the mount.
    factions: [p.reputations, p.tabards, p.tabard, p.potions, p.factionItems, p.mount, ...(p.attuned.length ? [p.attuned] : [])],
    // The rares killed, the time before each is back, and the zones' collections completed.
    rares: [p.rares, rareLeftAll(p), p.collections],
    // The spawn points down (only a hero who has killed one: the others' fingerprint is what it was).
    ...(Object.keys(p.spawnBack).length ? { spawns: spawnLeftAll(p) } : {}),
    // The gathering professions learned, and the crafts (only a hero who has one: the others' fingerprint is what it was).
    professions: p.professions,
    ...(Object.keys(p.crafts).length || p.recipes.length || p.craftQueue.length || Object.keys(p.craftCds).length ? { crafts: [p.crafts, p.recipes, p.craftCds, p.craftQueue, g.rng.craft.state, g.craftCast] } : {}),
    // The timed buffs, only a hero who has one (the others' fingerprint is what it was).
    ...(p.buffs.length ? { buffs: p.buffs } : {}),
    // The factions whose turn-in materials are kept, only a hero who keeps some.
    ...(p.keepFor.length ? { keepFor: p.keepFor } : {}),
    // The talents held, only a hero who has some (the others' fingerprint is what it was).
    ...(Object.keys(p.talents).length ? { talents: p.talents } : {}),
    // The achievements, the statistics, the subzones discovered and the bosses killed.
    record: [p.achievements, p.stats, p.explored, p.bossKills],
    // The weekly raid: its lockouts, the hero's DKP, the guild's loot rule, and the raid under way.
    raids: [p.raidLocks, p.dkp, p.guild.lootRule, g.run?.raid && [g.run.raid.weekId, g.run.raid.down, g.run.raid.killed, g.run.raid.epics.map((e) => `${e.item.id ?? e.item.name}>${e.who}`), g.run.raid.dkp, g.run.raid.ended, g.run.raid.others.length]],
    zone: [p.zone, p.questsDone.length, p.questsGiven, g.zone.travel?.to, g.zone.phase, g.zone.outing, g.zone.track.map((n) => n.kind[0] + (n.done ? 1 : 0)).join(''), g.zone.log.map((t) => [t.plan.name, t.got.join(), t.tries, t.turns, t.done ? 1 : 0, t.zone]), g.zone.task?.plan.name ?? null, g.zone.quests, g.group.map((m) => `${m.name}:${m.hp.toFixed(2)}`)],
    run: g.run && [g.run.seed, g.run.mode, g.run.i, g.run.patience, g.run.wipes, g.run.rng.state, g.run.won.map((i) => i.id ?? i.name), g.run.incidents.map((x) => `${x.at}:${x.inc}:${x.played}`), g.run.abuses, g.run.offSpec, g.run.inspected, g.run.blame?.state ?? null, g.run.prime && [g.run.prime.rep, g.run.prime.item?.name ?? null], null /* the removed faction potion's slot: the pinned hashes stay */, g.run.att, g.run.gaveUp, [...g.run.meters].map(([n, m]) => `${n}:${m.dealt.toFixed(1)}/${m.healed.toFixed(1)}/${m.activeMs}`), g.run.fight && [g.run.fight.t, g.run.fight.foeIds.length, g.run.fight.combat.rng.state, g.run.fight.combat.now, [...g.run.fight.combat.party].map((u) => `${u.id}:${u.hp.toFixed(1)}`)]],
    // The reputation (above) and the roll policy decide prices, rolls and the strangers' Needs.
    rolls: g.settings.rollPolicy,
    // The loot window open (its rows, its time) and the rule that settles it.
    loot: [g.settings.lootPolicy, g.loot && [g.loot.name, g.loot.src, g.loot.t, g.loot.rows.map((r) => (r.kind === 'coins' ? `${r.copper}pc` : `${r.it.id ?? r.it.name}×${r.count}${r.won ? 'w' : ''}${r.full ? 'f' : ''}`))]],
    rng: [g.rng.zone.state, g.rng.queue.state, g.rng.guild.state, g.rng.loot.state, g.rng.explore.state, g.rng.gather.state, g.rng.pvp.state, g.rng.social.state],
  });
}
