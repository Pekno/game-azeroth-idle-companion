import { tr } from '../i18n/index.ts';
import type { Game } from './game.ts';

/*
 * The hero's statistics (the achievements window's « Statistiques » tab): lifetime counts kept in Player.stats by id, in the
 * categories the window lists. The sites that count them are named in docs/sim.md. Nothing here draws from a random
 * stream, and no stat feeds the game but the achievements' (the `gold` counter, the `quests` one).
 */

export const STAT_CATS = [
  { id: 'perso', label: tr('Personnage') },
  { id: 'kills', label: tr('Victimes') },
  { id: 'deaths', label: tr('Morts') },
  { id: 'quests', label: tr('Quêtes') },
  { id: 'travel', label: tr('Voyages') },
  { id: 'instances', label: tr('Donjons & raids') },
  { id: 'social', label: tr('Social') },
  { id: 'professions', label: tr('Métiers') },
  { id: 'pvp', label: tr('JcJ') },
] as const;

export type StatCat = (typeof STAT_CATS)[number]['id'];

/** A statistic: its id (the key of Player.stats), its French label, its category; `money` ones are copper. */
export interface StatDef {
  id: string;
  label: string;
  cat: StatCat;
  money?: true;
}

export const STATS = [
  { id: 'goldLooted', label: tr('Or ramassé'), cat: 'perso', money: true },
  { id: 'goldQuests', label: tr('Or des récompenses de quête'), cat: 'perso', money: true },
  { id: 'goldSold', label: tr('Or des ventes'), cat: 'perso', money: true },
  { id: 'fortune', label: tr('Plus grosse fortune'), cat: 'perso', money: true },
  { id: 'goldRepairs', label: tr('Or dépensé en réparations'), cat: 'perso', money: true },
  { id: 'goldSupplies', label: tr('Or dépensé en provisions'), cat: 'perso', money: true },
  { id: 'retreats', label: tr('Retraites'), cat: 'perso' },
  { id: 'kills', label: tr('Créatures tuées'), cat: 'kills' },
  { id: 'elites', label: tr('Élites tués'), cat: 'kills' },
  { id: 'rares', label: tr('Rares tués'), cat: 'kills' },
  { id: 'dungeonBosses', label: tr('Boss de donjon vaincus'), cat: 'kills' },
  { id: 'raidBosses', label: tr('Boss de raid vaincus'), cat: 'kills' },
  { id: 'deaths', label: tr('Morts'), cat: 'deaths' },
  { id: 'wipes', label: tr('Wipes en donjon ou en raid'), cat: 'deaths' },
  { id: 'questsDone', label: tr('Quêtes terminées'), cat: 'quests' },
  { id: 'questsGivenUp', label: tr('Quêtes abandonnées'), cat: 'quests' },
  { id: 'questsPutOff', label: tr('Quêtes remises (sac plein ou bourse vide)'), cat: 'quests' },
  { id: 'outings', label: tr('Sorties'), cat: 'travel' },
  { id: 'hearths', label: tr('Pierre de foyer utilisée'), cat: 'travel' },
  { id: 'trainTrips', label: tr('Voyages chez le maître de classe'), cat: 'travel' },
  { id: 'walksHome', label: tr('Retours à pied (pierre de foyer pas prête)'), cat: 'travel' },
  { id: 'flights', label: tr('Vols pris'), cat: 'travel' },
  { id: 'discovered', label: tr('Sous-zones découvertes'), cat: 'travel' },
  { id: 'dungeonsDone', label: tr('Donjons terminés'), cat: 'instances' },
  { id: 'raidsDone', label: tr('Raids terminés'), cat: 'instances' },
  { id: 'groups', label: tr('Groupes rejoints'), cat: 'social' },
  { id: 'ninjas', label: tr('Ninjas exclus'), cat: 'social' },
  { id: 'recruits', label: tr('Membres recrutés'), cat: 'social' },
  { id: 'rollsWon', label: tr('Jets de butin gagnés'), cat: 'social' },
  { id: 'nodesGathered', label: tr('Nœuds récoltés'), cat: 'professions' },
  { id: 'skinned', label: tr('Créatures dépecées'), cat: 'professions' },
  { id: 'honorKills', label: tr('Victoires honorables'), cat: 'pvp' },
  { id: 'bgMatches', label: tr('Champs de bataille disputés'), cat: 'pvp' },
  { id: 'bgWins', label: tr('Champs de bataille gagnés'), cat: 'pvp' },
  { id: 'pvpFights', label: tr('Combats contre des joueurs'), cat: 'pvp' },
  { id: 'pvpWins', label: tr('Combats gagnés contre des joueurs'), cat: 'pvp' },
  { id: 'pvpDeaths', label: tr('Morts face à des joueurs'), cat: 'pvp' },
] as const satisfies readonly StatDef[];

export type StatId = (typeof STATS)[number]['id'];

/** The ids a save may hold (sanitizeV4). */
export const STAT_IDS: readonly string[] = STATS.map((s) => s.id);

/** Adds `n` to a statistic. */
export function stat(g: Game, id: StatId, n = 1): void {
  g.player.stats[id] = (g.player.stats[id] ?? 0) + n;
}

/** A statistic's value (0 before any). */
export const statOf = (g: Game, id: StatId): number => g.player.stats[id] ?? 0;

/** The statistics of a category, in the table's order. */
export const statsOf = (cat: StatCat): StatDef[] => STATS.filter((s) => s.cat === cat);

/** A boss of an instance falls: the per-boss count, and the kills of dungeon or raid bosses. */
export function bossDown(g: Game, inst: string, boss: number, raid: boolean): void {
  const list = (g.player.bossKills[inst] ??= []);
  while (list.length <= boss) list.push(0);
  list[boss]++;
  stat(g, raid ? 'raidBosses' : 'dungeonBosses');
}

/** One line of the boss kills: an instance's boss, its name, how many times it fell. */
export interface BossKill {
  inst: string;
  boss: number;
  name: string;
  kills: number;
}

/** The bosses the hero has killed, by instance (dungeons then raids, as the world lists them), in their order. */
export function bossKills(g: Game): BossKill[] {
  const out: BossKill[] = [];
  const insts = [...g.content.dungeons, ...g.content.raids];
  for (const d of insts) {
    const k = g.player.bossKills[d.id];
    if (!k) continue;
    d.bosses.forEach((b, i) => {
      if ((k[i] ?? 0) > 0) out.push({ inst: d.id, boss: i, name: b.name, kills: k[i] });
    });
  }
  return out;
}
