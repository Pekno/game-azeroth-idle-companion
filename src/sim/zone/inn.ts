import { tr } from '../../i18n/index.ts';
import { buildTowns, nearestTown, townById, townPages, type Town } from '../towns.ts';
import { TOWN_PAGES, type InnWhy, type TownPage } from './types.ts';
import { CONFIG } from '../config.ts';
import { autoBuyBag, bagsNews } from '../bags.ts';
import { craftReady } from '../crafting.ts';
import { stopDummy } from '../dummy.ts';
import { recipeNews } from '../goods.ts';
import { stat } from '../stats.ts';
import { petFull, petHeal } from '../pet.ts';
import { autoTrain, trainWaits, type TrainResult } from '../trainer.ts';
import { townTrip } from './route.ts';
import type { Game } from '../game.ts';
import { registrarNews } from '../guild.ts';
import { repairBill, repairGear, type RepairResult } from '../forge.ts';
import { homeWalkMs, stablesNews, walkBackMs } from '../mount.ts';
import { goHome, heroAt, homeTown, homeWalk, metresOf, nightTown, townNameOf } from './walk.ts';
import { emissaryNews } from '../reputation.ts';
import { quartermasterNews } from '../quartermaster.ts';
import { deliverOrders } from '../artisans.ts';
import { innSale, type InnSale } from '../player.ts';
import { bestTier, mealBill, noMeal, mealKinds, potionReserve, adoptPotions, isPotionKind, restock, supplyKinds, supplyNews, type SupplyBought } from '../road.ts';
import type { SupplyKind } from '../types.ts';
import { setOff } from './travel.ts';
import { cap } from './quests.ts';
import { homeMs, hearthLeftMs, flightMarksOf, landed } from './trip.ts';
import { newOuting } from './track.ts';
import { endSum } from './summary.ts';
import { dropShift } from './cast.ts';

const Z = CONFIG.zone;

/**
 * The pages open where the group is (issue #502): the night's town (`nightTown`), none when the night has no town (a far home with no route).
 * A content with no town at all opens every page, as before.
 */
function pagesHere(g: Game): readonly TownPage[] {
  const town = nightTown(g);
  if (town) return townPages(g, town);
  return buildTowns(g.content).length ? [] : TOWN_PAGES;
}

/** The pages a trip home needs one of, by its reason (`errands` reads the same ones); a reason left out needs none. */
const NEEDS: Partial<Record<InnWhy, readonly TownPage[]>> = { worn: ['forge'], full: ['inn', 'merchant', 'forge'], out: ['inn', 'merchant'] };

/** The hearthstones cast home, as the chat says it: the hero's alone, or the group's. */
export const stonesText = (g: Game): string => (g.group.length > 1 ? tr('le groupe utilise ses pierres de foyer') : tr('tu utilises ta pierre de foyer'));

/**
 * Back to the inn for the night: after the outing's last step, by the hearthstone, or with nothing
 * left to eat. The group casts its hearthstones there (zoneStep plays the legs); `outing` stays
 * where it was until dawn.
 */
export function startInn(g: Game, why: InnWhy = 'end'): void {
  const z = g.zone;
  endSum(g, why);
  // The way home is walked at the mount's pace (a road shift is cast at a step's walk, not on these legs).
  dropShift(g);
  z.phase = 'inn';
  z.t = 0;
  z.task = null;
  z.hearth = false;
  z.rezzed = false;
  z.shopDone = false;
  z.meal = noMeal();
  // The night's town (issue #502): the home town, or the nearest one that has the page the hero came for (a tab asked, the Forge for worn gear, a buyer for a full bag: nobody buys at the Horde's Thorium Point, #630).
  const home = homeTown(g, z.at && z.atZone === g.player.zone ? z.at : null);
  const need = z.townAsk ? [z.townAsk] : (NEEDS[why] ?? null);
  const wants = home && need && !townPages(g, home).some((p) => need.includes(p)) ? nearestTown(g, heroAt(g), g.player.zone, need) : null;
  z.town = (wants ?? home)?.id ?? null;
  // Spells wait and the outing ends (issue #502): the night is spent at the nearest town with the hero's class trainer, when his home has none; the trip is played between the way home and the night, and again on the way back.
  z.trainMs = 0;
  let trip: { name: string; ms: number; fare: number } | null = null;
  if (why === 'end' && !need && home && trainWaits(g) && !townPages(g, home).includes('trainer')) {
    const to = nearestTown(g, heroAt(g), g.player.zone, ['trainer']);
    const cost = to && to.id !== home.id ? townTrip(g, home, to) : null;
    if (to && cost) {
      z.town = to.id;
      z.trainMs = cost.ms;
      // The fare, out and back (townTrip priced it so the purse pays both).
      g.player.gold = Math.max(0, g.player.gold - cost.fare * 2);
      trip = { name: to.name, ms: cost.ms, fare: cost.fare * 2 };
      stat(g, 'trainTrips');
    }
  }
  // The home town is in another zone (the side has none here: the Horde in Redridge, the Alliance in Swamp of Sorrows…): the night is spent there, so the group travels to it, out and back, as to a trainer's town.
  const night = z.town ? townById(g.content, z.town) : null;
  let far = false;
  if (!trip && night && night.zone !== g.player.zone) {
    const here: Town = { ...night, id: 'town:here', zone: g.player.zone, at: heroAt(g), name: g.zoneDef().name, people: [] };
    const cost = townTrip(g, here, night);
    if (cost) {
      z.trainMs = cost.ms;
      g.player.gold = Math.max(0, g.player.gold - cost.fare * 2);
      trip = { name: night.name, ms: cost.ms, fare: cost.fare * 2 };
      far = true;
    } else {
      // No route to it (a Horde hero in Teldrassil has none to Moonglade): the night stays in the zone, at its own town or none, never a street of another zone with no leg.
      z.town = nearestTown(g, heroAt(g), g.player.zone, null)?.id ?? null;
      if (z.town && townById(g.content, z.town)!.zone !== g.player.zone) z.town = null;
    }
  }
  const trainSay = (): void => {
    if (!trip) return;
    const s = Math.round(trip.ms / 1000);
    const time = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const fare = trip.fare > 0 ? tr` · ${trip.fare} cuivre de voyage` : '';
    g.say(far ? tr`${g.group.length > 1 ? tr('Le groupe part') : tr('Tu pars')} pour ${trip.name} (${time})${fare}.` : tr`Des sorts t’attendent : ${g.group.length > 1 ? tr('le groupe part') : tr('tu pars')} t’entraîner à ${trip.name} (${time})${fare}.`, far ? 'dim' : 'gold');
  };
  // (The first leg still goes home; the trip to the trainer's town is said on its own line.)
  const inn = trip && home && !far ? home.name : far ? g.zoneDef().name : townNameOf(g);
  const stones = stonesText(g);
  const at = tr`étape ${z.outing}/${z.track.length}`;
  // The Hearthstone is on its hour's cooldown (Classic's): the group walks back the road it walked out, every walk between two pulls
  // (#42; shorter on a mount: homeWalkMs); a cast starts the cooldown. A long enough outing always ends on a ready stone.
  if (hearthLeftMs(g) > 0) {
    z.walk = homeWalk(g, homeWalkMs(g));
    goHome(g, why);
    const mins = Math.ceil(hearthLeftMs(g) / 60_000);
    const group = g.group.length > 1;
    const lead = why === 'end' ? tr('Fin de la sortie') : why === 'out' ? tr('Plus de provisions') : why === 'full' ? tr('Sac plein') : why === 'worn' ? tr('Équipement abîmé') : tr('Retour');
    g.say(
      tr`${lead} : la pierre de foyer n’est pas prête (${mins} min), ${group ? tr('le groupe rentre') : tr('tu rentres')} à pied à ${inn} (${at}${z.leg?.kind === 'home' && z.leg.yd > 0 ? ` · ${metresOf(z.leg.yd)} m` : ''}).`,
      why === 'out' || why === 'full' || why === 'worn' ? 'orange' : 'dim',
    );
    trainSay();
    g.emit({ type: 'inn', leg: 'walk' });
    stat(g, 'walksHome');
    g.touch('tracker', 'inventory');
    return;
  }
  z.walk = 0;
  goHome(g, why === 'end' ? 'end-stone' : `${why}-stone`);
  g.player.hearthCd = g.content.hearthstone.cooldownMs;
  g.say(
    why === 'end' ? tr`Fin de la sortie : ${stones} pour rentrer à ${inn}.`
    : why === 'out' ? tr`Plus de provisions : ${stones} pour rentrer à ${inn} (${at}).`
    : why === 'full' ? tr`Sac plein : ${stones} pour rentrer à ${inn} (${at}).`
    : why === 'worn' ? tr`Équipement abîmé : ${stones} pour rentrer à ${inn} et passer à la forge (${at}).`
    : tr`${cap(stones)} pour rentrer à ${inn} (${at}).`,
    why === 'out' || why === 'full' || why === 'worn' ? 'orange' : 'dim',
  );
  trainSay();
  g.emit({ type: 'inn', leg: 'hearth' });
  stat(g, 'hearths');
  g.touch('tracker', 'inventory');
}

/**
 * The night's business at the Town, in this order: a better potion in the bag than the one carried takes over the stack (the
 * lower tier sold back: road.ts adoptPotions); the loot sold (what it sells for pays for the supplies, then for the repairs); the
 * food and the drink (what it bought, `bought`, for `spent`); the Forge with « Réparer automatiquement » (before the food and the
 * drink when the gold can't pay both its bill and theirs, road.ts mealBill: the food took a poor hero's last copper and the gear
 * went unpaid for dozens of nights, issue #187); the trainer; the potions, healing and
 * mana, with what is left over a reserve (road.ts potionReserve: a luxury next to the gear and the spells, bought after them: the potions
 * of the 50s ate the Forge's gold and the gear broke); and last the bag, « Acheter chaque nuit un plus grand sac »
 * (bags.ts autoBuyBag), with what the potions' reserve leaves. A potion short of gold doesn't open the Town window.
 */
function errands(g: Game): { sold: InnSale; short: boolean; bought: SupplyBought; spent: number; fix: RepairResult | false | null; train: TrainResult } {
  g.zone.shopDone = true;
  const open = pagesHere(g);
  const has = (...pages: TownPage[]): boolean => pages.some((p) => open.includes(p));
  adoptPotions(g);
  // Only what the town's people offer (Classic's own towns): any vendor buys the junk, the innkeeper or a merchant sells the food, the blacksmith repairs.
  const sold = has('inn', 'merchant', 'forge') ? innSale(g) : { n: 0, copper: 0 };
  deliverOrders(g);
  // Short of gold for both (the owner, 2026-11-16): the Forge first; else the provisions first (22 Oct 2026).
  const repairs = has('forge') && g.player.autoRepair;
  const forgeFirst = repairs && g.player.gold < repairBill(g) + mealBill(g);
  const early = forgeFirst ? repairGear(g, true) : null;
  const meals = has('inn', 'merchant') ? restock(g, mealKinds(g)) : { short: false, bought: {} as SupplyBought, spent: 0 };
  const fix = forgeFirst ? early : repairs ? repairGear(g, true) : null;
  // The trainer before the potions: a trip made for the spells the purse covered must not lose the last of them to a potion (the hero walked the 9 minutes again for it, #522).
  const train = has('trainer') ? autoTrain(g) : { trained: [], spent: 0, short: false };
  const potions = has('merchant') ? restock(g, supplyKinds(g).filter(isPotionKind), potionReserve(g)) : { short: false, bought: {} as SupplyBought, spent: 0 };
  if (has('merchant')) autoBuyBag(g, potionReserve(g));
  return { sold, short: meals.short, bought: { ...meals.bought, ...potions.bought }, spent: meals.spent + potions.spent, fix, train };
}

/**
 * Called into a dungeon on the way to the Town (the hearthstone cast, the night not begun: dungeon after dungeon, a
 * trip home for worn gear), or landed at another zone's Town before its window opened: the group still does its
 * business there first, the window left shut. Not on the way to the flight master: the departure has no errands.
 */
export function townErrands(g: Game): void {
  if ((g.zone.phase === 'inn' || landed(g)) && !g.zone.shopDone) errands(g);
}

/**
 * In at the Town: the innkeeper buys back the junk and restocks the supplies, then the blacksmith repairs the gear
 * (« Réparer automatiquement chaque nuit », as far as the gold goes); the Town window opens when the restock or the
 * repair fell short for lack of gold, or every night with « Ouvrir la boutique chaque nuit »; landed at another zone's
 * Town (`always`), every time.
 */
export function openShop(g: Game, always = false): void {
  const z = g.zone;
  // The news (the innkeeper's new food or drink; the charter, a place, a tier, a faction's good, a mount or a bag the hero can
  // now afford), once a session each.
  const fresh = (news: string | null): boolean => {
    if (!news || z.registrar.includes(news)) return false;
    z.registrar.push(news);
    return true;
  };
  // Before the restock: with « Toujours la meilleure », it takes the new tier tonight.
  const open = pagesHere(g);
  const page = (p: TownPage, news: string | null): boolean => open.includes(p) && fresh(news);
  const news = (open.includes('inn') || open.includes('merchant') ? supplyNews(g) : []).filter(fresh);
  const supplies = news.map((n) => n.split(':')[1] as SupplyKind);
  // (The innkeeper's food and drink, the merchant's potions: each said by its seller.)
  for (const [who, kinds] of [[tr('L’aubergiste'), supplies.filter((k) => !isPotionKind(k))], [tr('Le marchand'), supplies.filter(isPotionKind)]] as const) {
    if (kinds.length) g.say(tr`${who} a du nouveau à ton niveau : ${kinds.map((k) => bestTier(g.content, k, g.player.level).name).join(', ')}.`, 'gold', 'loot');
  }
  const { sold, short, bought, spent, fix, train } = errands(g);
  const repairShort = !!fix && fix.short;
  const repaired = fix ? fix.spent : 0;
  // What the night cost, every night the group spends at the Town (the title card says it when the window stays shut).
  g.emit({ type: 'errands', sold, bought, spent, repaired, short, repairShort, trained: train.trained.length, trainSpent: train.spent, trainShort: train.short });
  const registrar = page('guild', registrarNews(g));
  // The emissary's tabard, then its recipes (a new rank that opens one is news again), each marked once.
  const tabardNews = page('emissary', emissaryNews(g));
  const recipes = page('emissary', recipeNews(g));
  const emissary = tabardNews || recipes;
  const quartermaster = page('quartermaster', quartermasterNews(g));
  const stables = page('stables', stablesNews(g));
  const merchant = page('merchant', bagsNews(g));
  // A craft waiting in the queue plays at the Town: the window opens for it (crafting.ts).
  const crafting = craftReady(g);
  // The player came for a tab (goTown): this night's window is theirs, and the ask is spent.
  const asked = z.townAsk;
  z.townAsk = null;
  // A town with no page open opens no window (Classic's camp has nothing to show); the errands event above still fired.
  if (!open.length) return;
  if (!always && !asked && !g.settings.innShop && !short && !repairShort && !train.short && !registrar && !emissary && !quartermaster && !stables && !merchant && !crafting && !supplies.length) return;
  z.shop = { t: 0, sold, short, repairShort, trainShort: train.short, trained: train.trained.length, trainSpent: train.spent, repaired, bought, spent, registrar, emissary, quartermaster, stables, merchant, crafting, supplies, ...(asked ? { asked } : {}) };
  g.emit({ type: 'shop' });
  // The bag too: its « Vendre » works while the window is open.
  g.touch('shop', 'tracker', 'inventory');
}

/** « Repartir », or the shop's timer: the night goes on. */
export function closeShop(g: Game): void {
  const z = g.zone;
  if (!z.shop) return;
  z.shop = null;
  // A cast under way is dropped: nothing was spent (crafting.ts). The training dummy is in the window: it stops, its meters are kept (dummy.ts).
  g.craftCast = null;
  stopDummy(g);
  // The arrival window of a flight: a mount bought there shortens the flight's marks under the frozen clock, so the
  // landing goes on from the window's moment, not from wherever the new marks put `t` (the walk out, then in).
  if (z.phase === 'travel' && landed(g)) {
    const at = flightMarksOf(g).land + Z.flight.landMs * Z.flight.shopAt;
    if (z.t > at + CONFIG.tickMs) z.t = at;
  }
  g.touch('shop', 'tracker', 'inventory');
}

export function innStep(g: Game, dt: number): void {
  const z = g.zone;
  const I = Z.inn;
  const night = homeMs(z) + z.trainMs;
  const dawn = night + I.stayMs;
  const crossed = (at: number) => z.t >= at && z.t - dt < at;
  const group = g.group.length > 1;
  if (crossed(night)) {
    g.say(tr`${group ? tr('Le groupe passe') : tr('Tu passes')} la nuit à ${townNameOf(g)}.`, 'faint');
    g.emit({ type: 'inn', leg: 'stay' });
  }
  // Inside: the innkeeper, before going up to sleep.
  if (!z.shopDone && z.t >= night + I.stayMs * I.shopAt) openShop(g);
  if (z.t >= night && z.t < dawn) {
    // A night's sleep: everyone is full by dawn, whatever they came in with.
    const k = (dt * 100) / I.stayMs;
    g.group.forEach((m) => {
      m.hp = Math.min(100, m.hp + k);
      m.mana = Math.min(100, m.mana + k);
    });
    petHeal(g, k);
  }
  if (crossed(dawn)) {
    g.group.forEach((m) => {
      m.hp = 100;
      m.mana = 100;
      // The innkeeper fills the partners' stock again (free: they are not the hero's purse).
      delete m.stock;
    });
    petFull(g);
    // A trip asked during the night: from the inn's door to the flight master, no second hearthstone and no walk back
    // (the landing rolls the new outing).
    if (z.travel) {
      setOff(g, true);
      return;
    }
    newOuting(g);
    g.say(tr`Bien reposé, ${group ? tr('le groupe repart') : tr('tu repars')} en chasse.`, 'faint');
    g.emit({ type: 'inn', leg: 'back' });
    g.touch('tracker');
  }
  if (z.t >= dawn + walkBackMs(g) + z.trainMs) {
    z.phase = 'wait';
    z.t = 0;
    z.walk = 0;
  }
}
