import { pl, tr } from '../../i18n/index.ts';
import { fill, zoneById } from '../../content/index.ts';
import { isEliteRank, type MobDef, type MobRank, type QuestGoal, type QuestGoalKind, type QuestSummon, type ZoneDef } from '../../content/types.ts';
import type { ZoneFight, Pickup, PackLook, PackMember } from './types.ts';
import { killsOf, mobOf } from './pack.ts';
import { ghostYards, metresOf, townNameOf } from './walk.ts';
import { CONFIG } from '../config.ts';
import { checkAch } from '../achievements.ts';
import { buffsFor } from '../buffs.ts';
import { stat } from '../stats.ts';
import { creatureUnitOf, fightCost, newFight, ttk, type Unit } from '../combat/index.ts';
import { rezOptions, stoneGone } from '../battle-rez.ts';
import { buildParty, clearPower, enemyPets, enemyUnits, foeId, HERO_ID } from '../combat-party.ts';
import type { Game } from '../game.ts';
import { grayTop, leaveChance, sharedXp, stays, xpSplit } from '../guild.ts';
import { blowHook, deathWear } from '../forge.ts';
import { className, otherSide } from '../hero.ts';
import { learnFromPvp } from '../mastery.ts';
import { killHonor, personRank } from '../honor.ts';
import { deSide, honorable, isSkull, type PvpEnemy } from '../pvp.ts';
import { groupedFor } from '../quest-group.ts';
import { factionOfZone, gainReputation, killRep } from '../reputation.ts';
import { lootRound } from '../loot-conditions.ts';
import { openLoot } from '../loot-window.ts';
import { know } from '../members.ts';
import { gainXP } from '../player.ts';
import { petGainXP } from '../hunter-pet.ts';
import { isHeroPet, ofOwner, petsSet } from '../pet.ts';
import { stonePockets } from '../stones.ts';
import { isRareRank, rareKilled, rareNow, rareUp } from '../rares.ts';
import { foeCost, heroKeyPinned, potionPocket, zonePull } from '../road.ts';
import { Rng } from '../rng.ts';
import { mobXp } from '../scale.ts';
import { clamp, msg, thousands, type Seg } from '../text.ts';
import { type Mate, type Role } from '../types.ts';
import { markStep } from './step.ts';
import { creatureName, nextLine, giveUp, creditKills, cap } from './quests.ts';
import { logWork, refreshLog } from './log.ts';
import { stepSeen, rezzer } from './trip.ts';
import { killPoint } from './spawns.ts';
import { meetLevel, rollLevel, encounterWeight, questTargets, pullPool, skullFoe } from './mobs.ts';
import { noteOutingDeath } from './danger.ts';
import { fightNode, held } from './tripfight.ts';
import { zoneMate } from './track.ts';
import { learn, lootDone, mobDrops, corpseLoot, coinShare } from './loot.ts';
import { zoneLeave } from './invite.ts';
import { keepRecap } from '../death-recap.ts';
import { startMourn } from './mourn.ts';

const Z = CONFIG.zone;
const O = Z.objectives;

/** What a pull is, rolled: the monster, its pack, the incident and the group's units (packRoll). Nothing of it has touched the game yet. */
export interface PackRoll {
  pick: MobDef;
  elite: boolean;
  mobs: number;
  obj: QuestGoalKind | null;
  line: number;
  rareNode: boolean;
  label: string;
  inc: ZoneFight['inc'];
  who: Mate | null;
  level: number;
  rank: MobRank;
  ambush: boolean;
  /** The group's fighters (built once: the pull cut priced them, the fight is made of them). */
  party: Unit[];
  units: Map<string, Mate>;
  /** A pack of monsters that stand together (the fight node's `pack`) and the level each rolled; null for one monster's pull. */
  pack: PackMember[] | null;
  levels: number[] | null;
}

/**
 * Whether the group would pull these monsters that come together: the pull's own rule (`objectives.maxCost`: « the most monsters whose fight the estimate prices at this
 * share of the hero's life or less », the cut `packRoll` makes in a pull it chooses), read for a pack met on the way, which nothing cuts. One it would not pull is gone
 * around (moments.ts `shunPack`, travel.ts `tripFight`): « nobody pulls three at once on a mage ». A monster alone is never asked: he fights what he cannot avoid.
 */
export function wouldPull(g: Game, pack: readonly PackMember[]): boolean {
  if (pack.length < 2) return true;
  const L = g.player.level;
  const { party } = buildParty(g, null);
  return fightCost(party, pack.map((m, i) => creatureUnitOf(g.content, m.mob.id, meetLevel(m.mob, L), { id: foeId(i) })), HERO_ID) <= O.maxCost;
}

/**
 * The pack the next pull is, drawn on `r`: fightStart's pick, its incidents' rolls, the monsters' level and the pull cut, with
 * no effect on the game besides `r`'s draws (no `know`, `learn`, `say`, the quest's ambush flag stays; the group's gear, made
 * once for a mate who has none, is its only write). Called on `g.rng.zone` by fightStart; `foreseePack` calls it on a copy.
 */
export function packRoll(g: Game, r: Rng): PackRoll {
  const L = g.player.level;
  const tank = zoneMate(g, 'tank');
  const heal = zoneMate(g, 'heal');
  const me = g.group[0];
  const tankLike = tank ?? (g.hero.style === 'tank' ? me : null);
  const z = g.zone;
  const node = fightNode(g);
  // The quest an objective step works (logWork: the same one nextStep picks, so the forecast draws what the pull will).
  const task = node?.kind === 'objective' ? logWork(g) : null;
  const ambush = !!task?.ambush;
  const line = task && !ambush ? nextLine(g, task) : -1;
  const goal = line >= 0 ? task!.plan.goals[line] : null;
  const obj: QuestGoalKind | null = ambush ? 'gather' : goal && (goal.kind === 'kill' || goal.kind === 'loot' || goal.kind === 'escort') ? goal.kind : null;
  const huntedAll = task && (obj === 'kill' || obj === 'loot') ? questTargets(g, task) : [];
  const huntedFair = huntedAll.filter((m) => !skullFoe(g, m));
  const hunted = huntedFair.length ? huntedFair : huntedAll;
  const rareNode = node?.kind === 'rare' && !!node.mob && rareUp(g.player, node.mob) && foeCost(g, node.mob.id, meetLevel(node.mob, L)) <= O.maxCost * O.skull;
  // An ordinary pull: the monster the walk to it led to (walk.ts planLeg: drawn on a copy of this stream among the monsters near the hero, the same draw), else the zone's by weight.
  const leg = z.leg;
  const walked = !hunted.length && !rareNode && !held(g) && leg && leg.mob && leg.step === z.outing && node?.kind === 'fight' ? leg.mob : null;
  // (The draw is made either way, one number of the stream, so the pulls after it are the same with or without a walk to read.)
  const pick = hunted.length ? r.weighted(hunted, (m) => m.weight ?? 1) : rareNode ? node.mob! : r.weighted(pullPool(g), (m) => encounterWeight(m, L));
  // A pack the walk met (monsters that stand together): each of them is a foe, whole and at its own level; it is never cut by the pull's cost nor joined by a leeroy.
  const pack = !hunted.length && !rareNode && node?.kind === 'fight' && node.pack && node.pack.length > (held(g) ? 0 : 1) ? node.pack : null;
  // The stranger's attacker (a road moment's « Aider », issue #532): that monster alone (the draw above is made either way).
  const helped = !hunted.length && !rareNode && !pack && node?.kind === 'fight' && node.help && node.mob ? node.mob : null;
  const pickMob = pack ? pack[0].mob : helped ?? walked ?? pick;
  const elite = pack ? pack.some((m) => isEliteRank(m.mob.rank)) : isEliteRank(pickMob.rank);
  let mobs = pack ? pack.length : elite || helped ? 1 : obj === 'escort' || obj === 'gather' ? 1 : tankLike ? zonePull(g) : 1;
  const label = obj === 'escort' || obj === 'gather' ? tr('Embuscade') : '';
  let inc: ZoneFight['inc'] = null;
  let who: Mate | null = null;
  const lee = g.group.find((m) => m.traits.includes('leeroy'));
  const afk = heal && heal.traits.includes('afk') ? heal : null;
  const underGear = g.group.find((m) => !m.me && m.role === 'tank' && m.traits.includes('gear')) ?? null;
  if (!elite && !pack && lee && r.chance(Z.incidents.leeroy)) {
    inc = 'leeroy';
    who = lee;
    mobs++;
  } else if (afk && r.chance(Z.incidents.afk)) {
    inc = 'afk';
    who = afk;
  } else if (underGear && r.chance(Z.incidents.gear)) {
    inc = 'gear';
    who = underGear;
  }
  const mob = pickMob;
  const levels = pack ? pack.map((m) => rollLevel(r, m.mob, L)) : null;
  // (a pack shows its highest level: the plate's colour and the gray rule read the one that matters most)
  const level = levels ? Math.max(...levels) : rollLevel(r, mob, L);
  const rank = mob.rank ?? 'normal';
  if (isRareRank(rank) && !pack) mobs = 1;
  const { party, units } = buildParty(g, inc === 'afk' ? who : null, { retreat: true });
  if (inc === 'gear') {
    const u = party.find((x) => units.get(x.id) === who);
    if (u) {
      u.base.armor *= CONFIG.dungeon.incidents.gear.armorK;
      u.base.hpMax = Math.max(1, Math.round(u.base.hpMax * CONFIG.dungeon.incidents.gear.hpK));
      u.hp = Math.min(u.hp, u.base.hpMax);
    }
  }
  if (!isRareRank(rank) && !pack) {
    let take = mobs - (inc === 'leeroy' ? 1 : 0);
    while (take > 1 && fightCost(party, Array.from({ length: take }, (_, i) => creatureUnitOf(g.content, mob.id, level, { id: foeId(i) })), HERO_ID) > O.maxCost) take--;
    mobs = take + (inc === 'leeroy' ? 1 : 0);
  }
  return { pick: pickMob, elite, mobs, obj, line, rareNode, label, inc, who, level, rank, ambush, party, units, pack, levels };
}

/**
 * The next fight: a monster of the zone by weight (a tank pulls two), or the current quest
 * objective's: its pack, elite, rare, wave, ambush or collecting target. The elite needs no tank.
 */
export function fightStart(g: Game): void {
  const pvp = fightNode(g);
  if (pvp?.kind === 'pvp' && pvp.pvp) return pvpFightStart(g, pvp.pvp);
  const r = g.rng.zone;
  const z = g.zone;
  const b = g.content.barks;
  const node = fightNode(g);
  const task = node?.kind === 'objective' ? logWork(g) : null;
  const roll = packRoll(g, r);
  // The quest's ambush is spent once the pack is rolled (packRoll reads it, and leaves it).
  if (task) task.ambush = false;
  const { pick: mob, elite, mobs, obj, line, rareNode, label, inc, who, level, rank, ambush, party, units, pack, levels } = roll;
  // A pro or a carry in the group (a carry lifts the party: CONFIG.combat.mods; a pro is found out on their first fight, a carry on arrival).
  for (const m of g.group.filter((m) => m.traits.includes('pro'))) know(g, m, 'pro');
  if (inc === 'leeroy') {
    know(g, who!, 'leeroy');
    g.say(tr`[Groupe] ${who!.name} : ${b.leeroyZone}`, 'party');
  } else if (inc === 'afk') {
    know(g, who!, 'afk');
    g.say(tr`[Groupe] ${who!.name} : ${b.afk}`, 'party');
  } else if (inc === 'gear') {
    // The under-geared tank (as in a dungeon, run.ts): armor and life short for this fight.
    learn(g, who!, 'gear');
    g.say(fill(b.gearShame, { who: who!.name }), 'gold');
  }
  const foes: Unit[] = [];
  const foeMob = pack ? new Map<string, MobDef>() : undefined;
  const foeLevel = pack ? new Map<string, number>() : undefined;
  for (let i = 0; i < mobs; i++) {
    const m = pack ? pack[i].mob : mob;
    const lv = levels ? levels[i] : level;
    const u = creatureUnitOf(g.content, m.id, lv, { id: foeId(i), name: m.name });
    foes.push(u);
    foeMob?.set(u.id, m);
    foeLevel?.set(u.id, lv);
  }
  const combat = newFight({
    content: g.content,
    rng: r.fork(),
    party,
    foes,
    // The pull from range (combat/opener.ts): not on monsters already fighting (an ambush, a pack that falls on the group, an escort's or a gathering's).
    opener: !ambush && !pack && obj !== 'escort' && obj !== 'gather',
    log: g.combat.logOn,
    logMax: CONFIG.combat.logMax,
    potion: potionPocket(g),
    manaPotion: potionPocket(g, 'mana'),
    stones: stonePockets(g),
    buffs: buffsFor(g, HERO_ID),
    onBlow: blowHook(g),
    onFall: (u) => {
      stoneGone(g, u);
      const m = units.get(u.id);
      if (m) fall(g, zf, m);
    },
    // A fleer that got away comes back with n of its kind (CONFIG.combat.creature.reinforce): they count as the pack's.
    onReinforce: (fleer, n) => {
      for (let i = 0; i < n; i++) {
        const kin = mobOf(zf, fleer.id) ?? mob;
        const u = creatureUnitOf(g.content, kin.id, fleer.level, { id: foeId(zf.foeIds.length), name: kin.name });
        zf.foeMob?.set(u.id, kin);
        zf.foeLevel?.set(u.id, fleer.level);
        zf.combat.addFoe(u);
        zf.foeIds.push(u.id);
        g.combat.names.set(u.id, u.name);
      }
      zf.mobs += n;
      zf.ttkMs = Math.min(CONFIG.combat.maxMs, Math.round(1000 * ttk(party, zf.combat.foes.filter((u) => u.alive))));
      g.say(tr`${(mobOf(zf, fleer.id) ?? mob).name} revient avec du renfort (${n}).`, 'faint');
    },
    ...rezOptions(g, units),
  });
  const zf: ZoneFight = {
    combat, t: 0, mobs, elite, obj, line, rareNode, label, inc, who, target: null, units, foeIds: foes.map((u) => u.id),
    ttkMs: Math.min(CONFIG.combat.maxMs, Math.round(1000 * ttk(party, foes))), seq: 0,
    mob, pvp: null, level, rank, shape: mob.shape ?? 'beast', name: mob.name, color: mob.color,
    ...(pack ? { pack, foeMob, foeLevel } : {}),
  };
  z.fight = zf;
  g.deathRecap = null;
  zf.target = frontTarget(zf);
  // The names the combat log's ids stand for (the hero is « Toi »).
  const names = g.combat.names;
  names.clear();
  for (const u of [...party, ...foes, ...combat.totems]) names.set(u.id, units.get(u.id)?.name ?? u.name);
  const many = g.group.length > 1;
  const you = many ? tr('vous') : tr('toi');
  const summon = task && line >= 0 ? summonOf(task.plan.goals[line], mob.id) : undefined;
  if (summon) g.say(summonLine(g, g.zoneDef(), summon, mob.name), 'dim');
  // A rare fought is a rare seen (the goal « Traquer » lists those).
  if (rareNode || isRareRank(rank)) g.player.rareSeen[mob.id] = rareNow(g.player);
  for (const m of pack ?? []) if (isRareRank(m.mob.rank ?? 'normal')) g.player.rareSeen[m.mob.id] = rareNow(g.player);
  if (rareNode) g.say(tr`Un monstre rare rôde : ${mob.name}${elite ? tr(' (élite)') : ''} !`, 'gold');
  else if (elite) g.say(tr`${mob.name} se dresse devant ${you} : un élite !`, 'gold');
  else if (isRareRank(rank)) g.say(tr`Un monstre rare rôde : ${mob.name} !`, 'gold');
  else if (pack) g.say(tr`${cap(packNames(pack))} ${many ? tr('vous') : tr('te')} tombent dessus ensemble (${zoneById(g.content, pack[0].zone)?.name ?? pack[0].zone}).`, 'dim');
  else if (obj === 'escort') g.say(tr`Embuscade ! ${cap(task!.plan.names[line])} se met à l’abri.`, 'dim');
  else if (obj === 'gather') g.say(tr`Embuscade pendant la cueillette : ${mob.name} !`, 'dim');
  g.emit({ type: 'fight' });
}

/** A pack's names, each kind once with its count (« 2 × Mottled Boar, Cougar »). */
export function packNames(pack: ReadonlyArray<{ mob: MobDef }>): string {
  const n = new Map<string, number>();
  for (const m of pack) n.set(m.mob.name, (n.get(m.mob.name) ?? 0) + 1);
  return [...n].map(([name, c]) => (c > 1 ? `${c} × ${name}` : name)).join(', ');
}

/** What brings the creature a goal's line hunts, when it has no spawn point of its own (`summon`): null for an ordinary foe. */
function summonOf(goal: QuestGoal | undefined, mobId: string): QuestSummon | undefined {
  if (goal?.kind === 'kill') return goal.target === mobId ? goal.summon : undefined;
  if (goal?.kind === 'loot') return goal.from.find((f) => f.mob === mobId)?.summon;
  return undefined;
}

/** The chat line just before a summoned creature's fight (no delay, no draw: the pull plays as any other). */
function summonLine(g: Game, zd: ZoneDef, s: QuestSummon, name: string): Seg[] {
  if (s.by === 'quest') return [`${name} surgit.`];
  if (s.by === 'mob') return [`${s.id ? creatureName(g, zd, s.id) : tr('Un monstre')} appelle ${name}.`];
  if (s.by === 'object') return [tr`${(s.id && g.content.objects[s.id]?.name) || tr('Un objet')} : ${name} apparaît.`];
  const it = s.id ? g.content.items[s.id] : undefined;
  return it ? msg`Tu utilises ${it} : ${name} apparaît.` : [tr`Tu utilises un objet : ${name} apparaît.`];
}

/**
 * The pack the walk now under way leads to, as nextStep would start it for the current step (null: the step is no pull, or
 * nextStep turns it into something else: a failed step, a node, an event, no target, a quest put off, a quest not taken, an ambush).
 * It draws nothing from the game: packRoll runs on a copy of the zone stream's state (the pull itself draws the same
 * numbers, as long as nothing moves in between), so the render can place the pack on the road before it comes.
 */
export function foreseePack(g: Game): PackLook | null {
  const z = g.zone;
  if (z.phase !== 'wait' && z.phase !== 'loot' && z.phase !== 'rest' && z.phase !== 'cast') return null;
  const node = z.track[z.outing];
  if (!node || node.failed) return null;
  if (node.kind === 'pvp') return node.pvp ? { kind: 'pvp', enemies: node.pvp } : null;
  if (node.kind === 'objective') {
    const t = logWork(g);
    if (!t || t.done || t.ambush || t.turns >= Z.quest.maxTurns) return null;
    const i = nextLine(g, t);
    if (i < 0) return null;
    const goal = t.plan.goals[i];
    if (goal.kind !== 'kill' && goal.kind !== 'loot' && goal.kind !== 'escort') return null;
    if (goal.kind !== 'escort') {
      if (!questTargets(g, t).length) return null;
      if (!groupedFor(g, t.plan.quest) && !questTargets(g, t).some((m) => !skullFoe(g, m))) return null;
    }
  } else if (node.kind !== 'fight' && node.kind !== 'rare') return null;
  // (buildParty makes the partners' gear when they have none: the forecast takes it back, the real pull makes it again.)
  const bare = g.group.filter((m) => !m.gear);
  let roll: PackRoll;
  try {
    roll = heroKeyPinned(g, () => packRoll(g, new Rng(g.rng.zone.state)));
  } finally {
    for (const m of bare) delete m.gear;
  }
  return { kind: 'mob', display: roll.pick.display, mob: roll.pick.id, mobs: roll.mobs, elite: roll.elite };
}

/** The faction the road's enemy players fight for: the other than the hero's. */
const enemySide = (g: Game): string => otherSide(g.content, g.player.race);

/**
 * A PvP step's fight (CONFIG.pvp): the group's units against the enemy players' (combat-party.ts enemyUnits), healer first,
 * on a fork of the pvp stream. No leeroy or AFK incident, no far-from-the-inn damage, no pull cut. Each enemy killed who isn't
 * gray to the hero is an honorable kill (the statistic, the achievements); the win gives no XP, coins or loot (pvpEnd).
 */
export function pvpFightStart(g: Game, enemies: readonly PvpEnemy[]): void {
  const z = g.zone;
  const L = g.player.level;
  const ordered = [...enemies].sort((a, b) => Number(b.role === 'heal') - Number(a.role === 'heal'));
  const { party, units } = buildParty(g, null, { pvp: true });
  const foes = enemyUnits(g, ordered);
  // A fall in the engine's opening blows (a ganker's first cast) waits until the fight exists.
  let live = false;
  let opening = 0;
  let openingPts = 0;
  const early: Mate[] = [];
  const combat = newFight({
    content: g.content,
    rng: g.rng.pvp.fork(),
    party,
    foes,
    minding: false,
    log: g.combat.logOn,
    logMax: CONFIG.combat.logMax,
    potion: potionPocket(g),
    manaPotion: potionPocket(g, 'mana'),
    stones: stonePockets(g),
    buffs: buffsFor(g, HERO_ID),
    onBlow: blowHook(g),
    ...rezOptions(g, units),
    onFall: (u) => {
      stoneGone(g, u);
      const m = units.get(u.id);
      if (!m) return;
      if (live) fall(g, zf, m);
      else early.push(m);
    },
    onKill: (u) => {
      // (A pet is no honorable kill.)
      if (u.kind === 'pet') return;
      if (!honorable(L, u.level)) return g.say(tr`${u.name} meurt (gris pour toi : aucune victoire honorable).`, 'faint');
      const pts = killHonor(L, u.level, personRank(u.name, u.level), g.group.filter((m) => !m.pet).length);
      if (live) {
        zf.honor = (zf.honor ?? 0) + 1;
        zf.honorPts = (zf.honorPts ?? 0) + pts;
      } else {
        opening++;
        openingPts += pts;
      }
      g.player.honor.kills += 1;
      g.player.honor.points += pts;
      stat(g, 'honorKills');
      g.say(tr`${u.name} meurt : victoire honorable (+${pts} honneur).`, 'gold');
      g.touch('save', 'honor');
      checkAch(g, 'hk');
    },
  });
  const zf: ZoneFight = {
    combat, t: 0, mobs: foes.length, elite: false, obj: null, line: -1, rareNode: false, label: '', inc: null, who: null, target: null, units,
    foeIds: foes.map((u) => u.id), ttkMs: Math.min(CONFIG.combat.maxMs, Math.round(1000 * ttk(party, foes))), seq: 0,
    mob: null, pvp: ordered, pvpPets: enemyPets(g, ordered), level: Math.max(...ordered.map((e) => e.level)), rank: 'normal', shape: 'humanoid', name: ordered[0].name, color: '#c0392b',
  };
  z.phase = 'come';
  z.t = 0;
  z.mobX = Z.pace.mobStartX;
  z.fight = zf;
  g.deathRecap = null;
  zf.target = frontTarget(zf);
  if (opening) {
    zf.honor = opening;
    zf.honorPts = openingPts;
  }
  const names = g.combat.names;
  names.clear();
  for (const u of [...party, ...foes, ...combat.totems]) names.set(u.id, units.get(u.id)?.name ?? u.name);
  stat(g, 'pvpFights');
  const many = g.group.length > 1;
  const you = many ? tr('vous') : tr('toi');
  const [e] = ordered;
  if (e.ganker) g.say(tr`${e.name} (${className(g.content, e.cls, e.gender)} ${isSkull(L, e.level) ? '??' : e.level}) fond sur ${you} : bien plus fort que ${you} !`, 'red');
  else if (ordered.length > 1) g.say(tr`Des joueurs ${deSide(enemySide(g))} attaquent !`, 'red');
  else g.say(tr`Un joueur ${deSide(enemySide(g))} attaque !`, 'red');
  g.emit({ type: 'fight' });
  live = true;
  for (const m of early) fall(g, zf, m);
}

/** A road PvP fight taught its group JcJ Maîtrise (mastery.ts learnFromPvp), when any enemy was not gray to the hero. */
function teachPvp(g: Game, f: ZoneFight, wipe = false): void {
  if (!f.pvp?.some((e) => honorable(g.player.level, e.level))) return;
  learnFromPvp(g, g.group, { wipe });
}

/**
 * A PvP fight is over, won (the enemies fell) or `fled` (the survivors rode off after CONFIG.pvp.fleeMs): the step counts as
 * passed, with no XP, reputation, coins, loot or skinning; the honorable kills were counted as the enemies fell.
 */
export function pvpEnd(g: Game, f: ZoneFight, fled = false): void {
  const z = g.zone;
  closeFight(g, f);
  stat(g, 'pvpWins');
  teachPvp(g, f);
  const n = f.honor ?? 0;
  const kills = n ? tr`${n} victoire${pl(n)} honorable${pl(n)} (+${f.honorPts ?? 0} honneur)` : tr('aucune victoire honorable');
  if (!fled) g.say(tr`${f.pvp!.length > 1 ? tr`Les joueurs ${deSide(enemySide(g))} sont vaincus` : tr`Le joueur ${deSide(enemySide(g))} est vaincu`}. Aucune XP ni butin : ${kills}.`, 'gold');
  z.t = 0;
  g.touch('tracker', 'hud');
  markStep(g);
  if (g.group.some((m) => m.hp <= 0)) {
    if (g.group[0].hp <= 0 && !rezzer(g)) {
      startMourn(g);
      return;
    }
    z.phase = 'fallen';
    z.t = 0;
    fallenLine(g);
    g.touch('party');
    return;
  }
  lootDone(g);
}

/** The enemy players ride off after CONFIG.pvp.fleeMs (no healer stalemate): the step counts as won, with no more honor. */
export function pvpFlee(g: Game, f: ZoneFight): void {
  g.say(tr`Les joueurs ${deSide(enemySide(g))} prennent la fuite.`, 'gold');
  // The fight is over for the hero, though the engine did not end it (potion.ts inFight reads `over`).
  f.combat.over = 'win';
  pvpEnd(g, f, true);
}

/**
 * A PvP step that came within view (CONFIG.zone.route.ahead steps ahead) is announced once, in red: the player who spots it can
 * hearth home before it. Read every tick, so a new outing, a stretched one and a reloaded one all say it (`revealed` is saved).
 */
export function revealPvp(g: Game): void {
  const z = g.zone;
  for (let i = z.outing; i < z.track.length && stepSeen(z, i); i++) {
    const n = z.track[i];
    if (n.kind !== 'pvp' || n.revealed || n.done || n.failed) continue;
    n.revealed = true;
    const k = i - z.outing;
    const who = deSide(enemySide(g));
    g.say(k <= 0 ? tr`Des joueurs ${who} t’attendent sur la route.` : tr`Des joueurs ${who} rôdent sur la route (dans ${k} étape${pl(k)}).`, 'red');
    g.touch('tracker', 'save');
  }
}

/** A member's role in the fight: the hero's is their solo style, a partner's their role. */
export const roleOf = (g: Game, m: Mate): Role => (m.me ? g.hero.style : m.role);

/**
 * Whom the front monster hits now (the engine's threat decides): the Mate its current target stands for, else the one it
 * hit last while they stand, else the first of the group on their feet. Null when nobody stands.
 */
export function frontTarget(f: ZoneFight): Mate | null {
  for (const id of f.foeIds) {
    const foe = f.combat.units.get(id);
    if (!foe?.alive || !foe.target) continue;
    const m = f.units.get(foe.target);
    if (m && m.hp > 0) return m;
  }
  if (f.target && f.target.hp > 0) return f.target;
  for (const m of f.units.values()) if (!m.pet && m.hp > 0) return m;
  return null;
}

/** The fight is over (won or lost): its meters are the last fight's, and nobody keeps its rage. */
export function closeFight(g: Game, f: ZoneFight): void {
  g.combat.fightMeters = new Map([...f.combat.units].map(([id, u]) => [id, u.meter]));
  keepRecap(g, f.combat, HERO_ID);
  clearPower(f.units);
}

/**
 * A member falls mid-fight (the engine's `onFall`). The hero's death costs the gear its 10 % here; the fight goes on
 * with the rest. Nobody left on their feet (the pets don't count): the wipe.
 */
export function fall(g: Game, f: ZoneFight, m: Mate): void {
  m.hp = 0;
  g.touch('party');
  if (m.pet && m.creature) g.say(isHeroPet(g, m) ? tr('Ton démon est mort.') : tr`${m.name} est mort.`, 'red');
  else if (m.pet) g.say(isHeroPet(g, m) ? tr('Ton familier est mort.') : tr`Le familier ${ofOwner(m.owner!)} est mort.`, 'red');
  else if (m.me) {
    g.say(tr('Tu es mort.'), 'red');
    g.emit({ type: 'death' });
    stat(g, 'deaths');
    // The price of death: the Forge's bill (CONFIG.wear.death), once per death; a player's kill wears nothing (Classic's rule).
    if (f.pvp) {
      stat(g, 'pvpDeaths');
      g.say(tr('Tué par un joueur : ton équipement ne s’use pas.'), 'faint');
    } else deathWear(g);
  } else g.say(tr`${m.name} est ${m.gender === 'f' ? tr('morte') : tr('mort')}.`, 'red');
  f.target = frontTarget(f);
  // (A member who ran off alive makes it a retreat, not a wipe: the engine says 'fled' and retreat.ts ends the fight.)
  if (!f.combat.party.some((u) => (u.alive || u.left) && u.kind !== 'pet')) death(g);
}

/**
 * The pack that stood on the way (never an objective's fight) is gone around from now on: the step is lost, its points stay met for the
 * outing (`metPts`); a trip's pack is passed for the trip (`travel.passed`). `when` opens the line said.
 */
export function goAround(g: Game, f: ZoneFight, when: string): void {
  const z = g.zone;
  if (f.pvp || f.obj) return;
  const met = fightNode(g);
  if (!met?.met || met.kind !== 'fight') return;
  if (held(g)) (z.travel!.passed ??= new Set()).add(met.point!);
  else met.failed = true;
  g.say(tr`${when} contourneras ${f.pack ? packNames(f.pack) : f.name}.`, 'faint');
  g.touch('tracker');
}

/** The wipe: nobody stands. The group's ghosts run back from the inn. */
export function death(g: Game): void {
  const z = g.zone;
  if (z.fight?.pvp) teachPvp(g, z.fight, true);
  if (z.fight) closeFight(g, z.fight);
  g.group.forEach((m) => (m.hp = 0));
  petsSet(g, 0);
  if (g.group.length > 1) g.say(tr('Le groupe a été vaincu.'), 'red');
  startMourn(g);
  // Killed by players: they ride off, and the step is lost (the ghost run reads the outing's step: it doesn't move).
  if (z.fight?.pvp) {
    const node = z.track[z.outing];
    if (node) node.failed = true;
    g.say(tr`Les joueurs ${deSide(enemySide(g))} repartent.`, 'faint');
    g.touch('tracker', 'save');
  }
  // Killed by what stood on the way: once back on his feet he goes around it, as a player does.
  if (z.fight) goAround(g, z.fight, tr('Une fois relevé, tu'));
  // A death on a trip's walk counts for the zone the pack stood in; at the cap the trip is given up (the hearthstone home, noteOutingDeath), not resumed.
  const trip = held(g);
  const capped = noteOutingDeath(g, trip ? z.travel!.fight?.pack?.[0]?.zone : undefined);
  if (trip) g.emit({ type: 'tripFight', died: true, gaveUp: !!capped });
  if (trip && capped) {
    z.travel = null;
    g.say(tr('Tu abandonnes le voyage.'), 'orange');
    g.touch('tracker', 'save');
  }
  // Dying on a quest objective: start it over after the resurrection, or give it up.
  const t = z.fight?.obj ? z.task : null;
  if (!t) return;
  t.tries++;
  t.ready = false;
  // An escort starts over: its ambushes are fought again.
  const line = z.fight!.line;
  if (line >= 0 && t.plan.goals[line].kind === 'escort') t.got[line] = 0;
  if (t.tries >= Z.quest.maxDeaths) giveUp(g, t, tr`${z.fight!.name} est trop fort pour ${g.group.length > 1 ? tr('ton groupe') : tr('toi')}`);
  g.touch('tracker');
}

/** The hero's ghost sets off from the inn. */
export function ghostLine(g: Game): void {
  const k = g.zone.outing;
  const yd = ghostYards(g);
  // The real walks: the ghost runs from the graveyard nearest the body (Classic's), the yards are the straight line.
  if (yd !== null) g.say(tr`Ton fantôme repart du cimetière : ${metresOf(yd)} m jusqu’à ton corps…`, 'faint');
  else g.say(tr`Ton fantôme repart de ${townNameOf(g)} : ${k ? tr`${k} étape${pl(k)} de route jusqu’à ton corps…` : tr('ton corps est tout près.')}`, 'faint');
}

/** « A, B et C ». */
const andList = (names: string[]): string => (names.length > 1 ? tr`${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0]);

/** The fight is won with someone down: who resurrects them, or whose ghost runs back. */
export function fallenLine(g: Game): void {
  const others = g.group.filter((m) => m.hp <= 0 && !m.me).map((m) => m.name);
  const meDead = g.group[0].hp <= 0;
  const rez = rezzer(g);
  if (rez) {
    if (rez.me) g.say(tr`Tu ressuscites ${andList(others)}.`, 'faint');
    else if (meDead) g.say(tr`${rez.name} te ressuscite${others.length ? tr`, ainsi que ${andList(others)}` : ''}.`, 'faint');
    else g.say(tr`${rez.name} ressuscite ${andList(others)}.`, 'faint');
  } else if (meDead) ghostLine(g);
  else g.say(others.length > 1 ? tr`Les fantômes de ${andList(others)} repartent de l’auberge : le groupe les attend.` : tr`Le fantôme de ${others[0]} repart de l’auberge : le groupe l’attend.`, 'faint');
}

/**
 * The group has fallen (a wipe: its ghost run is over, zoneStep 'dead'; a won fight with someone down is no wipe, as in a dungeon): the
 * dungeon's wipe moments on the road, one lever each, on the zone stream. A toxic partner looks for someone to blame (their line; the guild member walking along who
 * isn't toxic loses `toxic.wipeLoyalty`); a quitter tank may leave (`quitter.leaveOnWipe`, dead or alive); at most one tryharder, the
 * first whose roll succeeds (`tryhard.leaveOnWipe`). A loyal or a casual one stays (`stays`); a guild member's chance is `memberLeaveK` of
 * it. A road partner (`temp`) and the companion (`comp`) both leave: the companion loses loyalty and sulks (guild.ts memberLeftRoad).
 */
export function groupFell(g: Game): void {
  const r = g.rng.zone;
  const R = CONFIG.tags.rules;
  const b = g.content.barks;
  for (const t of g.group.filter((m) => !m.me && m.traits.includes('toxic'))) {
    learn(g, t, 'toxic', true);
    g.say(tr`[Groupe] ${t.name} : ${r.pick(b.toxicWipe)}`, 'party');
    for (const m of g.group) {
      const gm = m !== t && !m.me && !m.traits.includes('toxic') && (m.guild || m.comp) ? g.member(m.name) : undefined;
      if (gm) gm.loyalty = clamp(gm.loyalty + (R.toxic.wipeLoyalty ?? 0), 0, 100);
    }
    g.touch('guild');
  }
  const quitter = g.group.find((m) => (m.temp || m.comp) && m.role === 'tank' && m.traits.includes('quitter') && !stays(m, true));
  if (quitter && r.chance(leaveChance(g, quitter, R.quitter.leaveOnWipe ?? 0))) {
    learn(g, quitter, 'quitter', true);
    zoneLeave(g, quitter, b.quitterLeaves);
  }
  for (const m of [...g.group]) {
    if (!(m.temp || m.comp) || !m.traits.includes('tryhard') || stays(m, true)) continue;
    if (!r.chance(leaveChance(g, m, R.tryhard.leaveOnWipe ?? 0))) continue;
    learn(g, m, 'tryhard', true);
    g.say(tr`[Groupe] ${m.name} : ${r.pick(b.tryhardLeaves)}`, 'party');
    zoneLeave(g, m, tr('a quitté le groupe.'));
    break;
  }
}

export function fightEnd(g: Game): void {
  const z = g.zone;
  const r = g.rng.zone;
  const f = z.fight!;
  if (f.pvp) return pvpEnd(g, f);
  closeFight(g, f);
  const mob = f.mob!;
  const L = g.player.level;
  // At the level cap, no XP: the kill says its reputation instead, when the zone has a faction.
  const capped = L >= CONFIG.levels.max;
  // A hero lying dead at the kill gets no XP (the genre's rule); the quest and the loot are theirs still.
  const down = g.group[0].hp <= 0;
  // Gray to the group's highest member standing: the others earn half (Classic's rule, guild.ts grayTop).
  const standing = g.group.filter((m) => m.hp > 0);
  const top = grayTop(L, standing, f.level);
  const half = top ? CONFIG.levels.grayGroup : 1;
  // Shared by the standing members' levels (Classic's group XP, CONFIG.zone.xpGroupRate); a hero down has no share. The kill is
  // CMaNGOS's XP::Gain: BaseGain × 2 for an elite × the creature's ExperienceMultiplier (xpK); no bonus for a rare, none for the distance.
  const rate = Z.xpGroupRate[standing.length] ?? Z.xpGroupRate[Z.xpGroupRate.length - 1];
  const xpK = g.content.creatures[mob.id]?.xpK ?? 1;
  // A pack's monsters are each their own kind and level (sim/zone/pack.ts): its base is their sum; one monster's, its number of kills.
  const kills = f.pack ? killsOf(f) : null;
  const baseXp = (level: number): number =>
    kills ? kills.reduce((s, k) => s + mobXp(level, k.level, k.elite, g.content.creatures[k.mob.id]?.xpK ?? 1), 0) : mobXp(level, f.level, f.elite, xpK) * f.mobs;
  const killXp = (level: number) => Math.round(baseXp(level) * rate * (xpSplit(L, standing, level) / Math.max(1, standing.length)) * half);
  const xp = capped || down ? 0 : killXp(L);
  const fac = factionOfZone(g);
  const rep = fac ? gainReputation(g, fac.id, kills ? kills.reduce((s, k) => s + killRep(g, { level: k.level, mobs: 1, elite: k.elite, rareNode: false }), 0) : killRep(g, f)) : 0;
  // Coins: the monster's own range (beasts carry none), the hero's share of them. They wait in the loot window.
  const coins = coinShare(
    g,
    kills ? Math.round(kills.reduce((s, k) => s + k.mob.gold[0] + r.int(k.mob.gold[1] - k.mob.gold[0] + 1), 0)) : Math.round((mob.gold[0] + r.int(mob.gold[1] - mob.gold[0] + 1)) * f.mobs),
  );
  const shown = f.pack ? packNames(f.pack) : f.name;
  const what = f.pack ? tr`${shown} vaincus` : f.elite ? tr`${f.name} tombe !` : `${f.mobs > 1 ? tr`${f.mobs} × ${f.name} vaincus` : tr`${f.name} meurt`}.`;
  const halved = top ? tr` (moitié : gris pour ${top.name})` : '';
  gainXP(g, xp, `${what} ${xp ? tr`+${thousands(xp)} XP${halved}` : capped && rep ? tr`+${thousands(rep)} réputation` : down ? tr('Tu étais mort : aucune XP') : tr('Aucune XP')}.`);
  petGainXP(g, xp);
  // A member standing at the kill earns it at their level (gray to them: nothing).
  sharedXp(g, standing, killXp);
  const pickup: Pickup = [];
  const round = lootRound();
  if (kills) for (const k of kills) corpseLoot(g, mobDrops(g, { mob: k.mob }, round), pickup);
  else for (let k = 0; k < f.mobs; k++) corpseLoot(g, mobDrops(g, { mob }, round), pickup);
  // Every quest of the log that hunts it counts the kills (its targets and their credits), wherever the pull came from.
  if (kills) {
    const each = new Map<string, number>();
    for (const k of kills) each.set(k.mob.id, (each.get(k.mob.id) ?? 0) + 1);
    for (const [id, n] of each) creditKills(g, id, n);
  } else creditKills(g, mob.id, f.mobs);
  // (A quest the kills met is ready now; one with items waits for the loot window to close: lootDone reads the bag.)
  refreshLog(g);
  // A rare (a rare step's, a rare quest's, or met in an ordinary fight) is away for its respawn, and counts in the collection.
  stat(g, 'kills', f.mobs);
  if (kills) {
    const elites = kills.filter((k) => k.elite).length;
    if (elites) stat(g, 'elites', elites);
    for (const m of new Set(kills.filter((k) => isRareRank(k.mob.rank ?? 'normal')).map((k) => k.mob))) rareKilled(g, m);
  } else {
    if (f.elite) stat(g, 'elites', f.mobs);
    if (isRareRank(f.rank)) rareKilled(g, mob);
  }
  if (f.inc === 'leeroy' && f.who) f.who.affinity = (f.who.affinity ?? Z.affinity.start) + Z.affinity.leeroy;
  z.t = 0;
  g.touch('tracker', 'hud');
  // The step's bookkeeping at once (the objective's progress, the step counted); what comes next waits for the loot
  // window (lootDone), which reads the bag for the items a quest asks and finds the objective met. An objective met
  // waits for its turn-in (the reward frame, after the loot window), which counts the step.
  const t = f.obj ? z.task : null;
  // A fight on the way (met at a spawn point of the grid) puts that point down for its respawn.
  const met = fightNode(g);
  if (f.pack) for (const m of f.pack) killPoint(g, m.zone, m.point);
  else if (met?.kind === 'fight' && met.point !== undefined) killPoint(g, g.player.zone, met.point);
  if (t) {
    t.turns++;
    if (f.obj === 'escort' && f.line >= 0) t.got[f.line] = (t.got[f.line] ?? 0) + 1;
    // (The kills and ambushes may have met the objective already: its items, if any, are read once the loot window is closed, and the quest is made ready there: lootDone.)
  } else if (!held(g)) markStep(g);
  // The group stands at the bodies while the loot window is open (nothing to loot: on at once).
  const opened = openLoot(g, shown, 'kill', coins, pickup);
  // Someone lies dead: the loot waits on the corpse until the resurrection or the ghost run is over (zoneStep 'fallen').
  if (g.group.some((m) => m.hp <= 0)) {
    if (opened && g.loot) g.loot.held = true;
    if (g.group[0].hp <= 0 && !rezzer(g)) {
      startMourn(g);
      return;
    }
    z.phase = 'fallen';
    z.t = 0;
    fallenLine(g);
    g.touch('party');
    return;
  }
  if (opened) {
    z.phase = 'loot';
    z.t = 0;
    return;
  }
  lootDone(g);
}
