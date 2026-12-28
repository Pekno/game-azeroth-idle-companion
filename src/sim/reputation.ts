import { lang, tr } from '../i18n/index.ts';
import type { PvpFactionDef, ReputationDef, ZoneDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { checkAch } from './achievements.ts';
import type { Game } from './game.ts';
import { diplomacyK } from './racial-world.ts';
import { xpFactor } from './levels.ts';
import { pricedFor } from './rep.ts';
import { factionsHere, pageOpen } from './emissary.ts';
import { money, thousands } from './text.ts';

/*
 * The zones' reputation factions (the endgame's second pillar, CONFIG.reputation): the points the hero earns from the
 * quests that reward them and from the kills of a zone they hold, the genre's ladder from Neutre to Exalté, and what the
 * faction's emissary sells at the Town by rank: its tabard, and at Exalté the stables' epic mount discount
 * (mount.ts). Distinct from rep.ts, the hero's standing with strangers (0..100). Nothing here draws from a random stream.
 */

const R = CONFIG.reputation;

export type FactionRank = (typeof CONFIG.reputation.ranks)[number];
export type FactionRankId = FactionRank['id'];

/** The rank some points read as: the highest whose `min` they reach. */
export function reputationRank(points: number): FactionRank {
  let out: FactionRank = R.ranks[0];
  for (const r of R.ranks) if (points >= r.min) out = r;
  return out;
}

/** A rank's place on the ladder (Neutre 0 … Exalté 4). */
export const rankIndex = (id: FactionRankId): number => R.ranks.findIndex((r) => r.id === id);

/** The next rank to reach, or null at Exalté. */
export function nextRank(points: number): FactionRank | null {
  return R.ranks.find((r) => r.min > points) ?? null;
}

/** Where some points stand, as the genre's bar says it: the rank, the points, and the next rank's threshold (null at the top). */
export function standing(points: number): { rank: FactionRank; points: number; next: number | null } {
  return { rank: reputationRank(points), points, next: nextRank(points)?.min ?? null };
}

/** How far into the current rank (0..1), for a progress bar: full at Exalté. */
export function rankProgress(points: number): number {
  const rank = reputationRank(points);
  const next = nextRank(points);
  return next ? (points - rank.min) / (next.min - rank.min) : 1;
}

/**
 * « de la Garde de l’Aube », « des Veilleurs », « du Cercle », « d’Argent Dawn », « de Stormwind », « d’Elwynn Forest »: a
 * name (a faction's, a zone's, a monster's) after « de », its article contracted as French writes it. An English « The »
 * reads as the French article of its noun's number: « des Barrens », « des Hinterlands », « du Stockade ».
 */
export function ofName(name: string): string {
  if (lang() !== 'fr') return name;
  if (/^les /i.test(name)) return `des ${name.slice(4)}`;
  if (/^le /i.test(name)) return `du ${name.slice(3)}`;
  if (/^(la |l’|l')/i.test(name)) return `de ${name}`;
  const the = /^the (\S+)/i.exec(name);
  if (the) return `${/s$/i.test(the[1]) ? 'des' : 'du'} ${name.slice(4)}`;
  const article = Object.keys(NOUNS).find((a) => NOUNS[a].includes(/^[^\s-]+/.exec(name)?.[0] ?? ''));
  if (article) return `${article}${name}`;
  return /^[aeiouyàâéèêëîïôöûüœæ]/i.test(name) ? `d’${name}` : `de ${name}`;
}
/** The nouns the client's French names of factions and zones start with, by what « de » and their article make (« Confrérie du thorium » : « de la Confrérie du thorium »). */
const NOUNS: Record<string, string[]> = {
  'de la ': ['Confrérie', 'Forêt', 'Garde', 'Gorge', 'Ligue', 'Marche', 'Vallée'],
  'du ': ['Berceau', 'Bois', 'Cercle', 'Clan', 'Cratère', 'Défilé', 'Marais', 'Marécage'],
  'de l’': ['Aube'],
  'des ': ['Clairières', 'Contreforts', 'Exilés', 'Grumegueules', 'Hautes', 'Maleterres', 'Montagnes', 'Pitons', 'Profanateurs', 'Sentinelles', 'Steppes', 'Terres', 'Trolls', 'Voltigeurs'],
};

/** One of the other side's cities (FactionDef.reputations): the hero can have no standing with it. */
export const factionClosed = (g: Game, id: string): boolean =>
  g.content.factions.some((s) => s.id !== g.hero.race.faction && s.reputations.includes(id)) || (g.content.pvp?.factions[id] !== undefined && g.content.pvp.factions[id].side !== g.hero.race.faction);

/** The faction a zone belongs to for the hero's side (null: none), from the world's. */
export const factionOfZone = (g: Game, zone: ZoneDef = g.zoneDef()): ReputationDef | null => {
  const id = zone.factions?.[g.hero.race.faction as 'alliance' | 'horde'];
  return id ? (g.content.reputations[id] ?? null) : null;
};

/** The battleground faction of the hero's side whose goods are sold in a zone (CONFIG.bg.officers: Arathi Highlands, Alterac Mountains), or null. */
export function bgFactionOfZone(g: Game, zoneId: string): PvpFactionDef | null {
  for (const f of Object.values(g.content.pvp?.factions ?? {})) {
    if (f.side === g.hero.race.faction && CONFIG.bg.officers[f.id] === zoneId && f.goods.length) return f;
  }
  return null;
}

/** A faction of the world by id. */
export const factionById = (g: Game, id: string): ReputationDef | null => g.content.reputations[id] ?? pvpFaction(g, id);

/** The battlegrounds' factions as reputations (no zone), built once per content: they are not in `content.reputations`. */
const PVP_REPS = new WeakMap<object, Map<string, ReputationDef>>();
function pvpFaction(g: Game, id: string): ReputationDef | null {
  const pvp = g.content.pvp;
  const def = pvp?.factions[id];
  if (!pvp || !def) return null;
  let m = PVP_REPS.get(pvp);
  if (!m) PVP_REPS.set(pvp, (m = new Map()));
  let r = m.get(id);
  if (!r) m.set(id, (r = { id: def.id, name: def.name, zones: [] }));
  return r;
}

/** The hero's points with a faction (0 before any). */
export const factionPoints = (g: Game, id: string): number => g.player.reputations[id] ?? 0;

/** The hero has reached that rank with the faction. */
export const reached = (g: Game, id: string, rank: FactionRankId): boolean => factionPoints(g, id) >= R.ranks[rankIndex(rank)].min;

/** The factions the hero knows (some points, or their tabard, the other side's aside), in the world's order. */
export function knownFactions(g: Game): ReputationDef[] {
  const p = g.player;
  const own = Object.values(g.content.reputations).filter((f) => !factionClosed(g, f.id) && ((p.reputations[f.id] ?? 0) > 0 || p.tabards.includes(f.id)));
  const bg = Object.keys(g.content.pvp?.factions ?? {}).flatMap((id) => (!factionClosed(g, id) && (p.reputations[id] ?? 0) > 0 ? [factionById(g, id)!] : []));
  return [...own, ...bg];
}

/** The factions the hero is Exalté with (the character window's title lines). */
export const exaltedWith = (g: Game): ReputationDef[] => knownFactions(g).filter((f) => reached(g, f.id, 'exalte'));

/**
 * CMaNGOS's ReputationRank of some points: Hated 0 … Neutral 3, Friendly 4, Honored 5, Revered 6, Exalted 7. The ladder here starts at
 * Neutre (3), so the dump's `cap` (creature_onkill_reputation's MaxStanding) reads on it: a kill pays while the rank index is at most the cap.
 */
export const cmRank = (points: number): number => rankIndex(reputationRank(points).id) + 3;

/**
 * Adds reputation with a faction (whole points, CONFIG.reputation.max at most); a new rank says so in the chat. Returns
 * the points gained. `cap` (a CMaNGOS rank index, `cmRank`): nothing is gained once the standing is above it (Player::RewardReputation).
 */
export function gainReputation(g: Game, id: string, n: number, cap?: number): number {
  const f = factionById(g, id);
  const add = Math.round(n);
  if (!f || add <= 0) return 0;
  if (!g.content.reputations[id] && factionClosed(g, id)) return 0; // a battleground faction of the other side
  const p = g.player;
  const before = p.reputations[id] ?? 0;
  if (cap !== undefined && cmRank(before) > cap) return 0;
  const after = Math.min(R.max, before + add);
  if (after === before) return 0;
  p.reputations[id] = after;
  const was = reputationRank(before);
  const now = reputationRank(after);
  if (now.id !== was.id) {
    g.say(tr`Tu es maintenant ${now.name} auprès ${ofName(f.name)} !`, 'gold', undefined, 'rank', f.id);
    g.touch('inventory', 'hud', 'shop');
    if (now.id === 'exalte') {
      checkAch(g, 'exaltedWith', id);
      checkAch(g, 'exalted');
    }
  }
  g.touch('tracker', 'save');
  return after - before;
}

/**
 * A quest's reputation: what Classic's quest rewards each faction (the other side's aside), × Diplomacy, the
 * zone's faction first. (`_at`, the step, is unused since v121: the distance pays nothing; it stays for the callers' argument order.)
 */
export function questReps(g: Game, plan: { rep?: Record<string, number> }, _at: number = g.zone.outing): Array<{ faction: ReputationDef; points: number }> {
  const k = diplomacyK(g);
  const own = factionOfZone(g)?.id;
  return Object.entries(plan.rep ?? {})
    .flatMap(([id, v]) => {
      const faction = factionById(g, id);
      const points = Math.round(v * k);
      return faction && points > 0 && !factionClosed(g, id) ? [{ faction, points }] : [];
    })
    .sort((a, b) => Number(b.faction.id === own) - Number(a.faction.id === own));
}

/**
 * A fight's reputation with its zone's faction: CONFIG.reputation.kill per monster × the level gap's XP factor (a gray
 * monster gives none), × `special` for a rare step's monster or an elite, × Diplomacy. 0 without a faction.
 */
export function killRep(g: Game, f: { level: number; mobs: number; elite: boolean; rareNode: boolean }): number {
  if (!factionOfZone(g)) return 0;
  const k = f.elite || f.rareNode ? R.special : 1;
  return Math.round(R.kill * xpFactor(g.player.level, f.level) * f.mobs * k * diplomacyK(g));
}

/**
 * A dungeon's or raid's kills at the dump's own values (creature_onkill_reputation): each creature killed pays its factions' `value` to the
 * hero alone (members have no reputation), unsplit, × Diplomacy, kill by kill (so a cap reached mid-pack stops the rest).
 * Factions the world doesn't keep, or closed to the hero's side, pay nothing. One faint chat line says the sum. Returns the points by faction.
 */
export function killsRep(g: Game, kills: ReadonlyArray<{ id: string; n: number }>): Map<string, number> {
  const paid = new Map<string, number>();
  const k = diplomacyK(g);
  for (const { id, n } of kills) {
    const list = g.content.creatures[id]?.repOnKill;
    if (!list) continue;
    for (let i = 0; i < n; i++) {
      for (const r of list) {
        if (!factionById(g, r.faction) || factionClosed(g, r.faction)) continue;
        const got = gainReputation(g, r.faction, r.value * k, r.cap);
        if (got) paid.set(r.faction, (paid.get(r.faction) ?? 0) + got);
      }
    }
  }
  if (paid.size) {
    const text = [...paid].map(([fid, n]) => tr`+${thousands(n)} réputation auprès ${ofName(factionById(g, fid)!.name)}`).join(', ');
    g.say(`${text}.`, 'faint');
  }
  return paid;
}

/* ---------- the emissary: the faction's goods at the Town ---------- */

export type Good = 'tabard';

/** A good's rank (CONFIG.reputation.goods). */
export const goodRank = (good: Good | 'discount'): FactionRank => R.ranks[rankIndex(R.goods[good] as FactionRankId)];

/** A good's price as the hero pays it, at their reputation rank's rate (rep.ts pricedFor). */
export const goodPrice = (g: Game, good: Good): number => pricedFor(g, R.prices[good]);

export const tabardName = (f: ReputationDef): string => tr`Tabard ${ofName(f.name)}`;

/** Their emissary is at the Town: its purchases only happen while the Town window is open, like the innkeeper's. */
const TOWN = tr('L’émissaire de la faction est en ville : passe la nuit à l’auberge.');

/**
 * Why a good of the zone's faction can't be bought now (null: it can): no faction here, the rank not reached, bought
 * already (the tabard), the gold, the Town.
 */
export function goodBlock(g: Game, good: Good, factionId?: string): string | null {
  const f = factionId ? factionsHere(g).find((x) => x.id === factionId) : factionsHere(g)[0];
  if (!f) return tr('Aucune faction n’a d’émissaire ici.');
  const p = g.player;
  const rank = goodRank(good);
  if (!reached(g, f.id, rank.id)) return tr`Il faut être ${rank.name} auprès ${ofName(f.name)}.`;
  if (good === 'tabard' && p.tabards.includes(f.id)) return tr('Tu as déjà ce tabard.');
  if (p.gold < goodPrice(g, good)) return tr`Il te faut ${money(goodPrice(g, good))}.`;
  if (!pageOpen(g)) return TOWN;
  return null;
}

/** Refused: the reason in the chat. */
function refused(g: Game, good: Good, factionId?: string): boolean {
  const why = goodBlock(g, good, factionId);
  if (why) g.say(why, 'red');
  return !!why;
}

/** « Tabard » (the `buyTabard` command, at the quartermaster's): the tabard of one of the factions he serves (the first when none is named), worn at once when none is. */
export function buyTabard(g: Game, factionId?: string): boolean {
  if (refused(g, 'tabard', factionId)) return false;
  const p = g.player;
  const f = factionId ? factionsHere(g).find((x) => x.id === factionId)! : factionsHere(g)[0]!;
  const price = goodPrice(g, 'tabard');
  p.gold -= price;
  p.tabards.push(f.id);
  if (!p.tabard) p.tabard = f.id;
  checkAch(g, 'tabard');
  g.say(tr`Tu achètes le ${tabardName(f)} (${money(price)})${p.tabard === f.id ? tr(' et tu le portes') : ''}.`, 'gold', 'loot');
  g.touch('inventory', 'hud', 'save', 'shop');
  return true;
}

/** Wears one of the tabards bought (anywhere), or none (`null`). */
export function wearTabard(g: Game, id: string | null): boolean {
  const p = g.player;
  if (id !== null && !p.tabards.includes(id)) return false;
  if (p.tabard === id) return false;
  p.tabard = id;
  checkAch(g, 'tabard');
  const f = id ? factionById(g, id) : null;
  g.say(f ? tr`Tu portes le ${tabardName(f)}.` : tr('Tu ranges ton tabard.'), 'dim');
  g.touch('inventory', 'save');
  return true;
}

/**
 * What the emissary has new for the hero tonight, once a session each (zone.ts openShop opens the Town window on its tab
 * for it): the tabard once Amical and affordable. Null: nothing.
 */
export function emissaryNews(g: Game): string | null {
  const f = factionsHere(g).find((x) => tabardWaiting(g, x.id));
  return f ? `tabard:${f.id}` : null;
}

/** The faction's tabard is in reach: the rank reached, not bought, the gold there (wherever the hero stands: the goals read it away from the quartermaster). */
export const tabardWaiting = (g: Game, factionId: string): boolean =>
  reached(g, factionId, goodRank('tabard').id) && !g.player.tabards.includes(factionId) && g.player.gold >= goodPrice(g, 'tabard');
