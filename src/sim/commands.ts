import { settleWeek } from './honor.ts';
import { buyBag, setAutoBag } from './bags.ts';
import { calendarClock, cancelEvent, planEvent } from './calendar.ts';
import { repairGear, setAutoRepair } from './forge.ts';
import type { Game } from './game.ts';
import { roadChoice } from './zone/moments.ts';
import { CRAFTS, TOTEM_ELEMENTS, type CraftSkillId, type PvpSide, type ProfessionId, type TotemElement } from '../content/types.ts';
import { setAutoBuffs, useItem } from './buffs.ts';
import { cancelOrder, giveRecipe, orderWant, placeOrder } from './artisans.ts';
import { chooseSpec, craftAdd, craftCancel, disenchantAdd, learnCraft, learnRecipe, trainRecipe, unlearnCraft } from './crafting.ts';
import { buyBgGood, buyRank, markTurnIn } from './quartermaster.ts';
import { buyEmissaryFood, buyEmissaryMantle, buyEmissaryRecipe, buyMerchantGood } from './goods.ts';
import { talkCourted } from './rivals.ts';
import { buyPlace, buyTier, forgetContact, foundGuild, inviteContact, kickMember, offlineMembers, rejectTrial, renameGuild, setMemberNote, titularise, toggleAudit, toggleCompanion, trainMember } from './guild.ts';
import { choose } from './loot.ts';
import { dismissKick, kickFromGroup, voteKick } from './group-kick.ts';
import { seekGroup } from './quest-group.ts';
import { lootAll, lootRow, setLootPolicy } from './loot-window.ts';
import { buyMount } from './mount.ts';
import { setPosture } from './posture.ts';
import { drinkPotion } from './potion.ts';
import { emergency, interruptNow } from './hand.ts';
import { learn, unlearn } from './professions.ts';
import { setPoison } from './poisons.ts';
import { buyStableSlot, stablePet, tame } from './hunter-pet.ts';
import { setTotem } from './totems.ts';
import { learnTalents, resetTalents, setRole } from './talents.ts';
import { placeSpell, removeSlot, setAutoTrain, swapSlots, trainSpell } from './trainer.ts';
import { equipAt, moveBag, moveWorn, sellAt, unequip } from './player.ts';
import { destroyItem } from './quest-items.ts';
import { buyAttunement } from './attunement.ts';
import { exchange } from './exchange.ts';
import { setKeepFor, turnIn } from './turnin.ts';
import { runRelease } from './run.ts';
import { acceptProposal, enterDungeon, leaveQueue, startQueue, type QueueRequest } from './queue.ts';
import type { OutingGoal, RoadPick } from './zone/types.ts';
import { setOutingGoal, setWornBelow } from './zone/goal.ts';
import { buySupply, pickSupply, setHearthWhenFull, setHearthWhenOut, setInnShop, setRestock } from './road.ts';
import { gameWeek, raidChoose, setLootRule, startRaid } from './raid.ts';
import { buyTabard, wearTabard } from './reputation.ts';
import { bgOrder } from './bg/hero.ts';
import { stopNight } from './bg/night.ts';
import { raidLeaveAwayTry, raidNightTry } from './raid-night.ts';
import { bgAccept, bgForfeit, bgLeave, bgQueue, bgQuit } from './bg/queue.ts';
import { backToZone, giveUp, recruitMate } from './run.ts';
import { DOLL_SLOTS, INVITE_POLICIES, SLOTS, type SlotKey, RECRUIT_POLICIES, ROLL_POLICIES, type InvitePolicy, type LootPolicy, type LootRule, type RecruitPolicy, type RollChoice, type RollPolicy, type Role, type MealKind, type PotionKind, type SupplyKind } from './types.ts';
import { setWishFirst, unwish, wish } from './wishlist.ts';
import { resetDummy, setDummyLevel, startDummy, stopDummy } from './dummy.ts';
import { giveOrder, isOrderAsk, type MapOrderAsk } from './zone/order.ts';
import { acceptInvite, acceptQuest, closeShop, completeQuest, declineInvite, dismissOffer, eatByHand, goTown, recruitOffer, releaseSpirit, setAutoTravel, skipQuest, takeQuestBack, travelTo, useHearth, type TownPage } from './zone.ts';

/**
 * Every player action, as data. The UI only changes the game through these,
 * and the game journals them, so a seed + journal replays a session exactly.
 */
export type Command =
  | { type: 'acceptInvite' }
  | { type: 'releaseSpirit' }
  | { type: 'declineInvite' }
  | { type: 'recruitOffer' }
  | { type: 'dismissOffer' }
  | { type: 'travel'; zoneId: string }
  /** A click on a mark of the zone map (issue #500): the order it gives, or null to cancel the pending one. (`order` is the artisans'.) */
  | { type: 'mapOrder'; order: MapOrderAsk | null }
  | ({ type: 'startQueue' } & QueueRequest)
  | { type: 'leaveQueue' }
  | { type: 'acceptProposal' }
  | { type: 'enterDungeon' }
  | { type: 'roll'; rollId: number; choice: RollChoice }
  | { type: 'voteKick' }
  | { type: 'dismissKick' }
  /** « Exclure du groupe » / « Retirer du raid » (the unit menu): the hero puts someone out of their group (sim/group-kick.ts: at once in the zone, by vote in a dungeon, the seat filled from the guild in a raid). */
  | { type: 'kickFromGroup'; name: string }
  /** « Chercher un groupe » on a group quest (the quest log, the giver's frame): partners join for that quest (sim/quest-group.ts). */
  | { type: 'seekGroup'; quest: number }
  /** « Abandonner » / « Refuser » a quest (the quest log, the giver's frame): it leaves the log and is never offered by itself again, until `takeQuestBack` (sim/zone/log.ts skipQuest). */
  | { type: 'skipQuest'; quest: number }
  /** « Reprendre » a quest the player skipped, or a grey one: the next giver step offers it (sim/zone/log.ts takeQuestBack). */
  | { type: 'takeQuestBack'; quest: number }
  | { type: 'recruitMate'; name: string }
  | { type: 'backToZone' }
  /** In a battleground: send the hero to defend an own base or attack another (null: back to his own pick). */
  | { type: 'bgOrder'; place: string | null; flag?: PvpSide }
  /** Queue for a battleground (its id, `bg:3`): the match starts after the wait, while the hero quests. Refused in a dungeon or a match, queued, under its level, a deserter. */
  | { type: 'bgQueue'; bg: string }
  /** Leave the battleground's queue. */
  | { type: 'bgLeave' }
  /** Accept the battleground's proposal (false when there is none). */
  | { type: 'bgAccept' }
  /** Leave the match under way: a deserter for 15 min, the match lost. */
  | { type: 'bgQuit' }
  /** The catch-up's overrun ends a match that outlasted it: lost, no deserter wait, no renown cost. */
  | { type: 'bgForfeit' }
  /** « Arrêter la soirée »: the battleground night under way is over for the hero (a match under way plays on). */
  | { type: 'nightStop' }
  /** « Équiper » an item of the bag; with `slot`, the item was dropped on that slot of the doll and goes there if it can. */
  | { type: 'equip'; bagIndex: number; slot?: SlotKey }
  /** A worn piece dragged out of the character window into the bag: into `cell` (bag-cells.ts) or the first free one; onto a bag item that goes in that slot, the two swap (player.ts unequip). */
  | { type: 'unequip'; slot: SlotKey; cell?: number }
  /** A worn piece dragged onto another slot of the doll (a ring to the other finger): the two slots swap (player.ts moveWorn). */
  | { type: 'moveWorn'; from: SlotKey; to: SlotKey }
  | { type: 'sell'; bagIndex: number }
  /** « Détruire » a bag item (sim/quest-items.ts destroyItem): it is gone. The way to make room for a quest whose offer says the bag is full. */
  | { type: 'destroyItem'; bagIndex: number }
  /** An item of the bag dragged from a cell to another (bag-cells.ts counts them): it moves, tops up a stack of the same item, or swaps (player.ts moveBag). */
  | { type: 'moveBagItem'; from: number; to: number }
  | { type: 'toggleCompanion'; name: string }
  | { type: 'kickMember'; name: string }
  | { type: 'renameGuild'; name: string }
  /** « Inviter » on a contact or an applicant of the guild (guild.ts inviteContact), « Oublier » on one, and « Entraîner » a member (guild.ts trainMember). */
  | { type: 'inviteContact'; name: string }
  | { type: 'forgetContact'; name: string }
  | { type: 'trainMember'; name: string; kind?: 'pvp' }
  /** « Titulariser » / « Rejeter » a trial, and « Évaluer » / « Arrêter l’évaluation » a member (guild.ts). */
  | { type: 'titularise'; name: string }
  | { type: 'rejectTrial'; name: string }
  /** « Lui parler »: answers the rival guild's courtship once (+loyalty for gold). */
  | { type: 'talkCourted' }
  /** The catch-up's cap on new courtships (null lifts it); not saved. */
  | { type: 'poachCap'; left: number | null }
  /** The note on a member or a former member (guild.ts setMemberNote); `inviteContact` and `forgetContact` also take a former member's name. */
  | { type: 'setMemberNote'; name: string; note: string }
  | { type: 'toggleAudit'; name: string }
  | { type: 'setAutoEquip'; on: boolean }
  | { type: 'setRollPolicy'; policy: RollPolicy }
  | { type: 'setAutoAccept'; on: boolean }
  | { type: 'setInvitePolicy'; policy: InvitePolicy }
  /** « Recrutement » (settings.recruitPolicy): who joins by themselves at a dungeon's end and as a road partner leaves. */
  | { type: 'setRecruitPolicy'; policy: RecruitPolicy }
  /** « Masquer hors ligne » (settings.hideOffline): the guild window lists only the members online. */
  | { type: 'setHideOffline'; on: boolean }
  | { type: 'hearth' }
  /**
   * Drink a potion by hand (sim/potion.ts): the healing potion (no kind, or `potion`) or the mana potion (`mana`, issue #27); in a
   * fight through the automatic drink's path, out of one on the hero's life or mana.
   */
  | { type: 'drinkPotion'; kind?: PotionKind }
  /** Cut the cast of the foe in front with the hero's interrupt now, when it is ready, instead of after the reaction time (sim/hand.ts, issue #483). */
  | { type: 'interruptNow' }
  /** Cast one of the hero's emergency lines (a defensive cooldown, Blessing of Protection, Innervate) now, ahead of the automatic threshold (sim/hand.ts). */
  | { type: 'emergency'; line: string }
  /** Sit and eat one food (or drink one drink) now, on the walk between two pulls (zone.ts eatByHand, #105): a right click on its bag cell. */
  | { type: 'eat'; kind: MealKind }
  /** A goal of the absence summary (sim/goals.ts): home by hearthstone, the Town window opening on that tab (zone.ts goTown). */
  | { type: 'goTown'; tab: TownPage }
  | { type: 'setRestock'; kind: SupplyKind; n: number }
  | { type: 'setOutingGoal'; goal: OutingGoal }
  | { type: 'setWornBelow'; v: number }
  | { type: 'setHearthWhenOut'; on: boolean }
  | { type: 'setHearthWhenFull'; on: boolean }
  /** « Acheter » at the innkeeper's: `n` of the tier sold from `level` (missing: the one carried). */
  | { type: 'buy'; kind: SupplyKind; n: number; level?: number }
  /** What the night's restock buys: a tier's level, or 0 for « Toujours la meilleure ». Set anywhere. */
  | { type: 'pickSupply'; kind: SupplyKind; level: number }
  | { type: 'closeShop' }
  /**
   * The Town's training dummy (sim/dummy.ts): `start` (refused outside the open Town window, with a chat line), `stop` (the fight ends, its meters
   * stay in the try), `reset` (the try is archived and the meter starts over).
   */
  | { type: 'dummy'; act: 'start' | 'stop' | 'reset' }
  /** The dummy's level: the hero's (`same`) or three above (`boss`); the try is archived. */
  | { type: 'dummyLevel'; level: 'same' | 'boss' }
  /**
   * A tab click at the Town counts as an action: applyCommand's first line restarts the window's countdown, and that is
   * all it does (no shop open: nothing). Journaled like the others, so a replay stays exact; the autopilot never sends it.
   */
  | { type: 'shopTouch' }
  | { type: 'setInnShop'; on: boolean }
  | { type: 'setAutoTravel'; on: boolean }
  | { type: 'repair' }
  | { type: 'setAutoRepair'; on: boolean }
  /** « Acheter chaque nuit un plus grand sac » (bags.ts, issue #27). */
  | { type: 'setAutoBag'; on: boolean }
  /** « Boire les élixirs en donjon » (buffs.ts): the consumables carried are used as a dungeon or a raid starts, and kept from the nightly sale. */
  | { type: 'setAutoBuffs'; on: boolean }
  /** Sets aside (or stops setting aside) the materials a faction's turn-ins ask, at the level cap (sim/turnin.ts). */
  | { type: 'keepFor'; faction: string; on: boolean }
  /**
   * « Utiliser » an item of the bag by its cell (buffs.ts): an elixir, a flask, a food that lays a timed buff, anywhere out of a fight; or one of Argent Dawn's mantles,
   * which enchants the shoulders worn (`replace`: the player agreed to take off the enchantment there).
   */
  | { type: 'useItem'; bagIndex: number; replace?: boolean }
  /** The Town's registrar (only while the Town window is open, like `buy`): the charter, the next roster tier, a place. */
  | { type: 'charter'; weekId?: string }
  | { type: 'buyTier' }
  | { type: 'buyPlace' }
  /** The wishlist (item template ids of the world) and the random queue's « Préférer ma liste de souhaits ». */
  | { type: 'wish'; item: string }
  | { type: 'unwish'; item: string }
  | { type: 'setWishFirst'; on: boolean }
  /**
   * The zone's faction's emissary (only while the Town window is open): its tabard, its potion; a tabard
   * bought is worn anywhere (null: none). The stables (at the Town too): the first mount (1) or the epic one (2).
   */
  | { type: 'buyTabard'; faction?: string }
  | { type: 'wearTabard'; faction: string | null }
  | { type: 'buyMount'; tier: 1 | 2 }
  /**
   * The zone faction's emissary takes a repeatable quest's items for reputation (sim/turnin.ts): the turn-in's id (World.turnIns), `n` times (clamped to what
   * the bags hold); and the raid door's attunement (sim/attunement.ts), at the emissary of the door's faction. Both only while the Town window is open.
   */
  | { type: 'turnIn'; id: string; n: number }
  | { type: 'buyAttunement'; raidId: string }
  /** The emissary's class quest that exchanges items and gold for a piece (sim/exchange.ts, World.exchanges: tier 3), only while the Town window is open. */
  | { type: 'exchange'; id: string }
  /** The Town's goods vendor (only while the Town window is open): a bag of his, worn at once; the bag it replaces is sold back to him (sim/bags.ts). */
  | { type: 'buyBag'; item: string }
  /**
   * The Town's class trainer (only while the Town window is open, out of a group): the hero's role, one of their class, free (sim/talents.ts setRole); and « Oublier tes
   * talents », Classic's talent reset on the gold ladder of CONFIG.respec (resetTalents).
   */
  | { type: 'setRole'; role: Role }
  | { type: 'resetTalents' }
  /** The talent window's « Apprendre » (anywhere out of a fight): the talents clicked, one point each, in click order, all or nothing (sim/talents.ts learnTalents). */
  | { type: 'learnTalents'; picks: number[] }
  /** The Town's profession trainer (only while the Town window is open, out of a group): learn a gathering profession or its next rank for gold, or forget it for free (sim/professions.ts). */
  | { type: 'learnProfession'; prof: ProfessionId }
  | { type: 'unlearnProfession'; prof: ProfessionId }
  /**
   * The crafting professions (sim/crafting.ts): the Town's trainer teaches a craft or its next rank for gold and takes it back for free (the two main professions count
   * the gatherers too), a recipe by its trainer row (« Apprendre », at the Town) and a specialization (one a craft). `learnRecipe`: a recipe item of the bags (the cell), anywhere.
   * `craft`: `n` copies queued from anywhere (played at the Town's next stop), `craftCancel`: an entry of the queue by its place, or all of it (null).
   */
  | { type: 'learnCraft'; craft: CraftSkillId }
  | { type: 'unlearnCraft'; craft: CraftSkillId }
  | { type: 'craftSpec'; craft: CraftSkillId; spell: number }
  | { type: 'trainRecipe'; recipe: string }
  | { type: 'learnRecipe'; bagIndex: number }
  | { type: 'craft'; recipe: string; n: number; slot?: SlotKey; replace?: boolean }
  /** Enchanting: `craft` with a `slot` queues an enchantment on the piece worn there (`replace`: the player agreed to replace the one on it); `disenchant` queues a bag cell's item (the cast is at the Town). */
  | { type: 'disenchant'; bagIndex: number }
  | { type: 'craftCancel'; index: number | null }
  /** A guild member's craft (sim/artisans.ts): `order` places an order with a member (the hero's reagents, the member's cast), `orderCancel` cancels one by its number, from anywhere. */
  | { type: 'order'; member: string; recipe: string; slot?: SlotKey; replace?: boolean }
  | { type: 'orderCancel'; seq: number }
  /** `giveRecipe`: a recipe item of the bags (the cell) taught to a member who can learn it; `orderWant`: « Suivre » a recipe whose reagents the nightly sale keeps. */
  | { type: 'giveRecipe'; bagIndex: number; member: string }
  | { type: 'orderWant'; recipe: string; on: boolean }
  /** The emissary's recipes (only while the Town window is open): a recipe item at its rank and price (sim/goods.ts); and the goods vendor's reagents, tools and recipes (`n` lots). */
  | { type: 'buyRecipe'; item: string }
  | { type: 'buyGood'; item: string; n: number }
  /** « Acheter » lots of the emissary's food (Blessed Sunfruit, its Juice, the Manna Biscuit: goods.ts), at the Town. */
  | { type: 'buyFood'; item: string; n: number }
  /** « Acheter » one of the emissary's mantles (Argent Dawn's shoulder enchants, goods.ts), at the Town. */
  | { type: 'buyMantle'; item: string }
  | { type: 'buyRank'; item: string }
  /** « Remettre » a Marks of Honor quest `n` times to the quartermaster (sim/quartermaster.ts), at the Town: the id of a `pvp.turnIns` entry. */
  | { type: 'markTurnIn'; id: string; n: number }
  /** « Acheter » `n` lots of a battleground faction's good at the emissary of its zone (sim/quartermaster.ts bgGoods), at the Town. */
  | { type: 'buyBgGood'; item: string; n: number }
  /**
   * The class trainer's spells and the rotation bar (sim/trainer.ts): learn a rank (the Town window open, the gold), « Apprendre
   * automatiquement », and the bar's slots (0..9): a line of the class put on a slot (a swap when it was on the bar), a slot
   * emptied, two slots swapped. Each makes the bar the player's own (null = the spec's default rotation).
   */
  | { type: 'train'; spell: number }
  | { type: 'setAutoTrain'; on: boolean }
  /** « Donjons en mon absence » (settings.awayDungeons): a share of the offline catch-up is played in random dungeons (sim/offline.ts). */
  | { type: 'setAwayDungeons'; on: boolean }
  /** The group gives up the dungeon run under way (never a raid): the offline catch-up's bound on a run that crosses the end (sim/offline.ts). */
  | { type: 'giveUpRun' }
  | { type: 'placeSpell'; line: string; slot: number }
  | { type: 'removeSlot'; slot: number }
  | { type: 'swapSlots'; a: number; b: number }
  /**
   * The class's posture (sim/posture.ts): a line the hero has learned (pinned), null (automatic: the spec's default), or 'none'
   * (refused by a class that requires one). A real cast out of a fight, when the group next walks.
   */
  | { type: 'setPosture'; line: string | null }
  /**
   * The shaman's totem of an element (sim/totems.ts): a line the hero has learned (pinned), null (automatic: the role's default),
   * or 'none'. No cast: it is dropped at the next fight's pull.
   */
  | { type: 'setTotem'; element: TotemElement; line: string | null }
  /**
   * The rogue's poison of a hand (sim/poisons.ts): a line the hero has learned (pinned), null (automatic: the role's default), or
   * 'none'. A real cast out of a fight, when the group next walks, one hand at a time.
   */
  | { type: 'setPoison'; hand: 'main' | 'off'; line: string | null }
  /** The hunter tames a creature of the zone (sim/hunter-pet.ts): Classic's Tame Beast, a channel out of a fight. Refused with a red line (tameBlock). */
  | { type: 'tame'; creature: string }
  /** The stable at the Town (Écuries): buy the next slot (5 s, then 5 g). */
  | { type: 'buyStableSlot' }
  /** The stable at the Town: swap the active pet with slot `slot` (0-based); an empty slot takes it and leaves the race beast. */
  | { type: 'stablePet'; slot: number }
  /**
   * The weekly raid (sim/raid.ts): « Lancer le raid » with the week it is (the UI's ISO week from the wall clock, which
   * the sim never reads; headless, the game time's), the hero's call on a raid item (DKP: bid or leave; master looter:
   * keep or give), and the guild's loot rule.
   */
  | { type: 'startRaid'; raidId: string; weekId: string }
  | { type: 'raidNight' }
  | { type: 'raidLeaveAway' }
  /** The guild calendar (sim/calendar.ts): `at` the event's instant (ms), `tz` the local offset (minutes) the UI read for that date. */
  | { type: 'planEvent'; kind: 'raid' | 'bg'; raidId?: string; bg?: string; at: number; tz: number; repeat: boolean }
  | { type: 'cancelEvent'; id: number }
  | { type: 'raidLoot'; rollId: number; take: boolean }
  | { type: 'setLootRule'; rule: LootRule }
  /**
   * The loot window (sim/loot-window.ts): a row taken by a click, « Tout ramasser », and « Ramassage » (the Butin window):
   * what the hero takes of what is left when its time is up.
   */
  | { type: 'loot'; i: number }
  | { type: 'lootAll' }
  | { type: 'setLootPolicy'; policy: LootPolicy }
  /**
   * The quest giver's frames (zone.ts): « Accepter » on the offer, « Terminer la quête » on the reward; outside their
   * frame, nothing.
   */
  | { type: 'roadChoice'; id: number; pick: RoadPick }
  /** The UI's screen has a window or a veil over it (`on`), or no longer has: no « Sur la route » moment is raised meanwhile (#588). */
  | { type: 'screenCovered'; on: boolean }
  | { type: 'acceptQuest' }
  | { type: 'completeQuest' }
  /**
   * Not the player's: the offline catch-up's last step (sim/offline.ts endCatchUp), the guild's members progressing for
   * the `hours` of absence played (guild.ts offlineMembers), journaled so seed + save + journal replay the catch-up too.
   */
  | { type: 'guildAway'; hours: number }
  /**
   * Not the player's either: the wall clock in ms (a whole number ≥ 0), told by the UI at boot, every minute, and by the
   * offline catch-up before each slice. The sim never reads the clock: this is how the achievements get their dates.
   */
  | { type: 'clock'; now: number }
  /**
   * Not the player's either: the game's week id (the raid lockout's: the UI's ISO week, a number headless), told by the UI at boot, when
   * the week turns and by the offline catch-up before it starts. It settles the honor week that ended (sim/honor.ts settleWeek).
   */
  | { type: 'week'; weekId: string };

/** A craft that takes a slot of its own (a command's field is data: the ids are checked). */
const isCraft = (id: unknown): id is CraftSkillId => (CRAFTS as readonly unknown[]).includes(id) && id !== 'smelting';

export function applyCommand(g: Game, c: Command): unknown {
  // At the innkeeper's, any action restarts the window's countdown (the player's: not the catch-up's guildAway, nor the clock).
  if (g.zone.shop && c.type !== 'closeShop' && c.type !== 'guildAway' && c.type !== 'clock' && c.type !== 'week') g.zone.shop.t = 0;
  switch (c.type) {
    case 'acceptInvite': return acceptInvite(g);
    case 'releaseSpirit': return releaseSpirit(g) || runRelease(g);
    case 'declineInvite': return declineInvite(g);
    case 'recruitOffer': return recruitOffer(g);
    case 'dismissOffer': return dismissOffer(g);
    case 'travel': return travelTo(g, c.zoneId);
    case 'mapOrder': return c.order === null || isOrderAsk(c.order) ? giveOrder(g, c.order) : false;
    case 'startQueue': return startQueue(g, c);
    case 'leaveQueue': return leaveQueue(g);
    case 'acceptProposal': return acceptProposal(g);
    case 'enterDungeon': return enterDungeon(g);
    case 'roll': return choose(g, c.rollId, c.choice);
    case 'voteKick': return voteKick(g);
    case 'dismissKick': return dismissKick(g);
    case 'kickFromGroup': return kickFromGroup(g, c.name);
    case 'seekGroup': return seekGroup(g, c.quest);
    case 'skipQuest': return skipQuest(g, c.quest);
    case 'takeQuestBack': return takeQuestBack(g, c.quest);
    case 'recruitMate': return recruitMate(g, c.name);
    case 'backToZone': return backToZone(g);
    case 'bgOrder': return bgOrder(g, c.flag ? `flag:${c.flag}` : c.place);
    case 'bgQueue': return bgQueue(g, c.bg);
    case 'bgLeave': return bgLeave(g);
    case 'bgAccept': return bgAccept(g);
    case 'bgQuit': return bgQuit(g);
    case 'bgForfeit': return bgForfeit(g);
    case 'nightStop': return stopNight(g);
    case 'equip': return equipAt(g, c.bagIndex, DOLL_SLOTS.includes(c.slot as SlotKey) ? c.slot : undefined);
    case 'unequip': return unequip(g, c.slot, c.cell);
    case 'moveWorn': return moveWorn(g, c.from, c.to);
    case 'sell': return sellAt(g, c.bagIndex);
    case 'destroyItem': return destroyItem(g, c.bagIndex);
    case 'moveBagItem': return moveBag(g, c.from, c.to);
    case 'toggleCompanion': return toggleCompanion(g, c.name);
    case 'kickMember': return kickMember(g, c.name);
    case 'renameGuild': return renameGuild(g, c.name);
    case 'inviteContact': return inviteContact(g, c.name);
    case 'forgetContact': return forgetContact(g, c.name);
    case 'trainMember': return trainMember(g, c.name, c.kind === 'pvp' ? 'pvp' : 'pve');
    case 'titularise': return titularise(g, c.name);
    case 'rejectTrial': return rejectTrial(g, c.name);
    case 'talkCourted': return void talkCourted(g);
    case 'poachCap': g.poachLeft = c.left; return;
    case 'setMemberNote': return void setMemberNote(g, c.name, c.note);
    case 'toggleAudit': return toggleAudit(g, c.name);
    case 'setAutoEquip':
      g.player.autoEquip = c.on;
      g.touch('save', 'inventory');
      return;
    // The options are saved with the hero.
    case 'setRollPolicy':
      g.settings.rollPolicy = ROLL_POLICIES.includes(c.policy) ? c.policy : 'manual';
      g.touch('save', 'lootLog');
      return;
    case 'setAutoAccept':
      g.settings.autoAccept = c.on;
      g.touch('save');
      return;
    case 'setInvitePolicy':
      g.settings.invitePolicy = INVITE_POLICIES.includes(c.policy) ? c.policy : 'manual';
      g.touch('save');
      return;
    case 'setRecruitPolicy':
      g.settings.recruitPolicy = RECRUIT_POLICIES.includes(c.policy) ? c.policy : 'manual';
      g.touch('save');
      return;
    case 'setHideOffline':
      g.settings.hideOffline = c.on === true;
      g.touch('save');
      return;
    case 'hearth': return useHearth(g);
    case 'drinkPotion': return drinkPotion(g, c.kind === 'mana' ? 'mana' : 'potion');
    case 'interruptNow': return interruptNow(g);
    case 'emergency': return typeof c.line === 'string' ? emergency(g, c.line) : undefined;
    case 'eat': return c.kind === 'food' || c.kind === 'drink' ? eatByHand(g, c.kind) : undefined;
    case 'buyStableSlot': return buyStableSlot(g);
    case 'stablePet': return typeof c.slot === 'number' ? stablePet(g, c.slot) : undefined;
    case 'tame': return typeof c.creature === 'string' ? tame(g, c.creature) : undefined;
    case 'goTown': return goTown(g, c.tab);
    case 'setRestock': return setRestock(g, c.kind, c.n);
    case 'setOutingGoal': return setOutingGoal(g, c.goal);
    case 'setWornBelow': return setWornBelow(g, c.v);
    case 'setHearthWhenOut': return setHearthWhenOut(g, c.on);
    case 'setHearthWhenFull': return setHearthWhenFull(g, c.on);
    case 'buy': return buySupply(g, c.kind, c.n, c.level);
    case 'pickSupply': return pickSupply(g, c.kind, c.level);
    case 'closeShop': return closeShop(g);
    case 'dummy':
      if (c.act === 'start') return startDummy(g);
      if (c.act === 'stop') return stopDummy(g);
      if (c.act === 'reset') return resetDummy(g);
      return;
    case 'dummyLevel': return setDummyLevel(g, c.level);
    // The countdown was restarted above.
    case 'shopTouch': return;
    case 'setInnShop': return setInnShop(g, c.on);
    case 'setAutoTravel': return setAutoTravel(g, c.on);
    case 'repair': return repairGear(g);
    case 'setAutoRepair': return setAutoRepair(g, c.on);
    case 'setAutoBag': return setAutoBag(g, c.on === true);
    case 'setAutoBuffs': return setAutoBuffs(g, c.on);
    case 'keepFor': return setKeepFor(g, c.faction, c.on);
    case 'useItem': return useItem(g, c.bagIndex, c.replace === true);
    case 'charter': return foundGuild(g, c.weekId || gameWeek(g.time));
    case 'buyTier': return buyTier(g);
    case 'buyPlace': return buyPlace(g);
    case 'wish': return wish(g, c.item);
    case 'unwish': return unwish(g, c.item);
    case 'setWishFirst': return setWishFirst(g, c.on);
    case 'buyTabard': return buyTabard(g, typeof c.faction === 'string' ? c.faction : undefined);
    case 'wearTabard': return wearTabard(g, c.faction);
    case 'buyMount': return buyMount(g, c.tier === 2 ? 2 : 1);
    case 'turnIn': return turnIn(g, c.id, c.n);
    case 'buyAttunement': return buyAttunement(g, c.raidId);
    case 'exchange': return exchange(g, c.id);
    case 'buyBag': return buyBag(g, c.item);
    case 'setRole': return setRole(g, c.role);
    case 'resetTalents': return resetTalents(g);
    case 'learnTalents': return learnTalents(g, c.picks);
    case 'learnProfession': return learn(g, c.prof);
    case 'unlearnProfession': return unlearn(g, c.prof);
    case 'learnCraft': return isCraft(c.craft) ? learnCraft(g, c.craft) : false;
    case 'unlearnCraft': return isCraft(c.craft) ? unlearnCraft(g, c.craft) : false;
    case 'craftSpec': return isCraft(c.craft) ? chooseSpec(g, c.craft, c.spell) : false;
    case 'trainRecipe': return trainRecipe(g, c.recipe);
    case 'learnRecipe': return learnRecipe(g, c.bagIndex);
    case 'craft': return craftAdd(g, c.recipe, c.n, SLOTS.includes(c.slot as SlotKey) ? c.slot : undefined, c.replace === true);
    case 'disenchant': return disenchantAdd(g, c.bagIndex);
    case 'craftCancel': return craftCancel(g, c.index);
    case 'order': return placeOrder(g, c.member, c.recipe, SLOTS.includes(c.slot as SlotKey) ? c.slot : undefined, c.replace === true);
    case 'orderCancel': return cancelOrder(g, c.seq);
    case 'giveRecipe': return giveRecipe(g, c.bagIndex, c.member);
    case 'orderWant': return orderWant(g, c.recipe, c.on === true);
    case 'buyRecipe': return buyEmissaryRecipe(g, c.item);
    case 'buyGood': return buyMerchantGood(g, c.item, c.n);
    case 'buyFood': return buyEmissaryFood(g, c.item, c.n);
    case 'buyMantle': return buyEmissaryMantle(g, c.item);
    case 'buyRank': return buyRank(g, c.item);
    case 'markTurnIn': return markTurnIn(g, c.id, c.n);
    case 'buyBgGood': return buyBgGood(g, c.item, c.n);
    case 'train': return trainSpell(g, c.spell);
    case 'setAutoTrain': return setAutoTrain(g, c.on);
    case 'setAwayDungeons':
      g.settings.awayDungeons = !!c.on;
      g.touch('save');
      return;
    case 'giveUpRun':
      if (g.run && !g.run.raid && g.run.mode !== 'done' && g.run.mode !== 'over') giveUp(g);
      return;
    case 'placeSpell': return placeSpell(g, c.line, c.slot);
    case 'removeSlot': return removeSlot(g, c.slot);
    case 'swapSlots': return swapSlots(g, c.a, c.b);
    case 'setPosture': return setPosture(g, typeof c.line === 'string' ? c.line : null);
    case 'setPoison': return (c.hand === 'main' || c.hand === 'off') ? setPoison(g, c.hand, typeof c.line === 'string' ? c.line : null) : false;
    case 'setTotem': return TOTEM_ELEMENTS.includes(c.element) ? setTotem(g, c.element, typeof c.line === 'string' ? c.line : null) : false;
    case 'startRaid': return startRaid(g, c.raidId, c.weekId);
    case 'raidNight': return raidNightTry(g);
    case 'raidLeaveAway': return raidLeaveAwayTry(g);
    case 'planEvent':
      if (!Number.isSafeInteger(c.at) || !Number.isSafeInteger(c.tz) || Math.abs(c.tz) > 900) return false;
      if (c.kind === 'raid' && typeof c.raidId === 'string') return planEvent(g, { kind: 'raid', raidId: c.raidId }, c.at, c.tz, !!c.repeat);
      if (c.kind === 'bg' && typeof c.bg === 'string') return planEvent(g, { kind: 'bg', bg: c.bg }, c.at, c.tz, !!c.repeat);
      return false;
    case 'cancelEvent': return Number.isSafeInteger(c.id) ? cancelEvent(g, c.id) : false;
    case 'raidLoot': return raidChoose(g, c.rollId, c.take);
    case 'setLootRule': return setLootRule(g, c.rule);
    case 'loot': return lootRow(g, c.i);
    case 'lootAll': return lootAll(g);
    case 'setLootPolicy': return setLootPolicy(g, c.policy);
    case 'roadChoice': return roadChoice(g, c.id, c.pick);
    case 'screenCovered': g.zone.covered = c.on === true; return;
    case 'acceptQuest': return acceptQuest(g);
    case 'completeQuest': return completeQuest(g);
    case 'guildAway': return offlineMembers(g, c.hours);
    case 'week': return settleWeek(g, c.weekId);
    case 'clock':
      if (Number.isFinite(c.now) && c.now >= 0) {
        g.clock = Math.floor(c.now);
        // The retroactive grants (stamp 0: the load's, a headless run's) are dated by the first clock, as WoW dated 3.0's.
        let dated = false;
        for (const id of Object.keys(g.player.achievements)) {
          if (g.player.achievements[id] === 0 && g.clock > 0) {
            g.player.achievements[id] = g.clock;
            dated = true;
          }
        }
        if (dated) g.touch('achievements', 'save');
        calendarClock(g);
      }
      return;
  }
}
