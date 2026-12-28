import { tr } from '../i18n/index.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { pageOpen, servedHere } from './emissary.ts';
import { factionById, factionPoints, ofName, rankIndex, reached, reputationRank, type FactionRankId } from './reputation.ts';
import { money } from './text.ts';

/*
 * The raids' doors (CONFIG.reputation.attune): a raid that asks a standing with a faction and an attunement bought at that faction's
 * emissary. Classic's Naxxramas: Honored with the Argent Dawn, then the attunement quests (60 po at Honored, 30 po at Revered, free at
 * Exalted). Their item costs (Arcane Crystal, Nexus Crystal, Righteous Orb) are left out: the Nexus Crystal is disenchant-only and the
 * game has no Auction House. A raid without an entry has no such door.
 *
 * The other doors (CONFIG.reputation.questDoors): Classic's access quests of Molten Core, Blackwing Lair and Onyxia's Lair, read from the
 * hero's boss kills (player.bossKills), by side. A step is a dungeon boss to kill once; there is nothing to buy.
 */

const R = CONFIG.reputation;

type Door = (typeof R.attune)[string];

/** One step of a quest door: a dungeon boss, with whether the hero has killed it. */
export interface DoorStep {
  name: string;
  /** The dungeon's id and name. */
  inst: string;
  dungeon: string;
  done: boolean;
}

function stepOf(g: Game, s: { inst: string; boss: string }): DoorStep {
  const dj = g.content.dungeons.find((x) => x.id === s.inst);
  const at = dj ? dj.bosses.findIndex((b) => b.id === s.boss) : -1;
  if (!dj || at < 0) throw new Error(`The raid door asks ${s.boss} in ${s.inst}, which the world lacks`);
  return { name: dj.bosses[at].name, inst: s.inst, dungeon: dj.name, done: (g.player.bossKills[s.inst]?.[at] ?? 0) > 0 };
}

/** A raid's quest door for the hero's side (null: the raid has none of this kind). */
export function questDoorOf(g: Game, raidId: string): { quest: string; steps: DoorStep[] } | null {
  const d = R.questDoors[raidId]?.[g.hero.race.faction];
  if (!d) return null;
  return { quest: d.quest, steps: d.steps.map((s) => stepOf(g, s)) };
}

/** The steps of a raid's quest door, in order (empty: none), each done or not by the hero's boss kills. */
export const doorSteps = (g: Game, raidId: string): DoorStep[] => questDoorOf(g, raidId)?.steps ?? [];

/** A raid's door, or null when it has none. */
export const doorOf = (raidId: string): Door | null => R.attune[raidId] ?? null;

/** The attunement's price at the hero's standing with the door's faction (null: below the rank it asks). Never discounted by the city rate: Classic's price is flat. */
export function attunePrice(g: Game, raidId: string): number | null {
  const d = doorOf(raidId);
  if (!d || !reached(g, d.faction, d.rank)) return null;
  const rank = reputationRank(factionPoints(g, d.faction)).id;
  if (rank === 'exalte') return d.price.exalte;
  if (rank === 'revere') return d.price.revere;
  return d.price.honore;
}

/** The prices as a line: « 60 po à Honoré, 30 po à Révéré, gratuit à Exalté ». */
export function attuneTerms(raidId: string): string {
  const d = doorOf(raidId);
  if (!d) return '';
  const name = (id: FactionRankId) => R.ranks[rankIndex(id)].name;
  const p = (n: number) => (n > 0 ? money(n) : tr('gratuit'));
  return `${p(d.price.honore)} à ${name('honore')}, ${p(d.price.revere)} à ${name('revere')}, ${p(d.price.exalte)} à ${name('exalte')}`;
}

/**
 * Why the raid's door is shut (null: open, or none): the standing it asks, or the attunement not bought. This is the raid block's
 * reason, so the finder and the guild panel say where to go.
 */
export function doorBlock(g: Game, raidId: string): string | null {
  const q = questDoorOf(g, raidId);
  if (q) {
    const left = q.steps.filter((x) => !x.done);
    if (!left.length) return null;
    const raid = g.content.raids.find((r) => r.id === raidId);
    return tr`${raid?.name ?? tr('Ce raid')} : ${q.quest}, tue encore ${left.map((x) => `${x.name} (${x.dungeon})`).join(', ')}.`;
  }
  const d = doorOf(raidId);
  if (!d) return null;
  const f = factionById(g, d.faction);
  const name = f ? ofName(f.name) : tr('la faction');
  const raid = g.content.raids.find((r) => r.id === raidId);
  const rank = R.ranks[rankIndex(d.rank)].name;
  if (!reached(g, d.faction, d.rank)) return tr`${raid?.name ?? tr('Ce raid')} : il faut être ${rank} auprès ${name}, puis acheter l’harmonisation à son émissaire.`;
  if (!g.player.attuned.includes(raidId)) return tr`${raid?.name ?? tr('Ce raid')} : achète l’harmonisation à l’émissaire ${name} (${attuneTerms(raidId)}).`;
  return null;
}

/** Why the attunement can't be bought now (null: it can): what it asks, then the Town. */
export function attuneBlock(g: Game, raidId: string): string | null {
  return attuneNeed(g, raidId) ?? (pageOpen(g) ? null : tr('L’émissaire de la faction est en ville : passe la nuit à l’auberge.'));
}

/** What the attunement still asks, the Town aside (null: nothing): the emissary of the door's faction, the rank, bought already, the gold. */
export function attuneNeed(g: Game, raidId: string): string | null {
  const d = doorOf(raidId);
  if (!d) return tr('Ce raid n’a pas d’harmonisation.');
  const f = factionById(g, d.faction);
  if (!f) return tr('Cette faction n’existe pas ici.');
  if (!servedHere(g, d.faction)) return tr`Seul l’émissaire ${ofName(f.name)} la donne.`;
  if (g.player.attuned.includes(raidId)) return tr('Tu es déjà harmonisé.');
  if (!reached(g, d.faction, d.rank)) return tr`Il faut être ${R.ranks[rankIndex(d.rank)].name} auprès ${ofName(f.name)}.`;
  const price = attunePrice(g, raidId) ?? 0;
  if (g.player.gold < price) return tr`Il te faut ${money(price)}.`;
  return null;
}

/** « Acheter l’harmonisation » (the `buyAttunement` command, at the Town): the raid's door, once. */
export function buyAttunement(g: Game, raidId: string): boolean {
  const why = attuneBlock(g, raidId);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  const price = attunePrice(g, raidId) ?? 0;
  p.gold -= price;
  p.attuned.push(raidId);
  const raid = g.content.raids.find((r) => r.id === raidId);
  g.say(tr`Tu es harmonisé à ${raid?.name ?? tr('ce raid')}${price > 0 ? ` (${money(price)})` : tr(' (gratuit : tu es Exalté)')}.`, 'gold');
  g.touch('inventory', 'hud', 'save', 'shop');
  return true;
}

/**
 * A dungeon boss has just fallen (called right after stats.ts bossDown, whose count is then 1 on a first kill): for each quest door of
 * the hero's side that asks it, says the step and, on the last, the gold line. No RNG draw.
 */
export function doorProgress(g: Game, inst: string, boss: number): void {
  if ((g.player.bossKills[inst]?.[boss] ?? 0) !== 1) return;
  const id = g.content.dungeons.find((x) => x.id === inst)?.bosses[boss]?.id;
  for (const raid of g.content.raids) {
    const q = questDoorOf(g, raid.id);
    if (!q || !R.questDoors[raid.id][g.hero.race.faction].steps.some((s) => s.inst === inst && s.boss === id)) continue;
    const done = q.steps.filter((x) => x.done).length;
    if (done >= q.steps.length) g.say(tr`Tu es harmonisé à ${raid.name}.`, 'gold');
    else g.say(tr`Harmonisation de ${raid.name} : ${done}/${q.steps.length}.`, 'gold');
    g.touch('guild', 'save');
  }
}
