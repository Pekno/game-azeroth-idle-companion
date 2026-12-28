import { pl, tr } from '../i18n/index.ts';
import { foughtBosses } from '../sim/draws.ts';
import { quartermasterNames, quartermastersHere } from '../sim/emissary.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { ME } from '../sim/player.ts';
import { repRank } from '../sim/rep.ts';
import { encounterAt, packCount, repText, type Run } from '../sim/run.ts';
import { fmtT, thousands } from '../sim/text.ts';
import { esc, RANK_COLOR, rankPerks } from './kit.ts';
import { lootRuleTip } from './raid.ts';

/*
 * The tracker's block inside a run, a dungeon's or a raid's: one list of lines, the ones a dungeon or a raid has alone
 * under a condition. Every line but the time explains itself in the game's tooltip (`data-stip`, ui/spell-tip.ts), not a
 * `title`: the block is written again every 250 ms, and a native title never waits that long.
 */

const GOLD = '#ffd36b';
const GREEN = '#4cc75a';

/** One line of the block; `tip` is plain text (escaped here, and by the tooltip when it shows). */
function line(cls: string, html: string, tip?: string, style?: string): string {
  return `<div class="${cls}"${style ? ` style="${style}"` : ''}${tip ? ` data-stip="${esc(tip)}"` : ''}>${html}</div>`;
}

/** The tooltips of the run's lines. A raid's readiness only ever shows: the fight reads each seat's gear (sim/run.ts), not this score, and its tip says so. */
function runTrackerTips(g: Game, r: Run) {
  const rr = r.raid;
  const P = CONFIG.loot;
  const who = rr ? 'raid' : tr('groupe');
  const n = rr?.strangers ?? 0;
  const unknown = n ? tr` Les inconnus prennent les places vides, moins bien équipés, et tous les ${CONFIG.raid.incidentsPer} inconnus un incident de plus peut survenir.` : '';
  const rk = repRank(g.player.rep);
  return {
    title: rr ? tr`${rr.def.name}, ${rr.size} joueurs. Une seule tentative par semaine, avec ta guilde.` : r.others.length
      ? tr`${r.dungeon.name}, ${5 + r.others.length} joueurs : ton groupe de cinq et cinq autres. Le butin se lance à dix, le coffre attend le groupe au bout de la route.`
      : tr`${r.dungeon.name}. Le coffre attend le groupe au bout de la route.`,
    fights: tr('Les packs et les boss de la route : ceux que le groupe a vaincus, sur le total.'),
    boss: rr ? tr('Un boss vaincu le reste jusqu’à la semaine prochaine : le raid reprend après lui.') : tr('Les boss sur la route du groupe, dans l’ordre.'),
    pack: tr('Les monstres d’un pack se combattent par vagues, et chaque tank en prend un. Après un wipe, ceux qui sont tombés le restent et les vagues suivantes sont plus petites.'),
    rest: tr`Après un wipe, tout le ${who} se relève à ${CONFIG.dungeon.rezAt} %, et personne ne repart avant d’avoir fait le plein de vie et de mana.`,
    wipes: rr
      ? tr`Un wipe : tout le raid est à terre, l’esprit se libère (bouton ou compte à rebours), et ton équipement s’use comme à une mort. ${CONFIG.raid.tries} wipes sur un même boss, ou ${CONFIG.dungeon.tries} sur un même pack, arrêtent le raid pour la semaine ; les boss vaincus le restent.`
      : tr`Un wipe : tout le groupe est à terre, l’esprit se libère (bouton ou compte à rebours), et ton équipement s’use comme à une mort. ${CONFIG.dungeon.tries} wipes d’affilée sur un même combat et le groupe renonce : pas de coffre, pas de prime, et pas de malus de déserteur.`,
    readiness: rr ? tr`La part des places tenues par ta guilde à l’équipement conseillé, au lancement du raid (un tank compte triple, un soigneur double). Ici, ${rr.readiness.guild} de ta guilde et ${n} inconnu${pl(n)}.${unknown} C’est un repère : le combat ne lit pas ce score, mais l’équipement et le rôle de chacun.` : '',
    rule: rr ? tr`${lootRuleTip(rr.rule)} La règle se choisit dans le panneau Raid de la guilde.` : '',
    patience: tr`La patience du ${who}, de 0 à 100. Sous ${P.patience.voteBelow}, il vote pour t’exclure.${rr ? '' : tr` Un Besoin abusif la fait baisser, laisser un objet à qui en a besoin la fait remonter.`}`,
    cohesion: tr`Patience d’au moins ${P.cohesion.at} : le groupe fait ${CONFIG.combat.mods.cohesion.damageDone} % de dégâts en plus à chaque combat.`,
    prime: tr`Au coffre, si la patience est d’au moins ${P.prime.patience} et que tu n’as fait aucun Besoin abusif : +${repText(P.prime.rep)} de réputation, et une chance sur ${Math.round(1 / P.prime.chance)} d’un objet rien que pour toi.`,
    rep: tr`Réputation : ${rk.name} (${Math.round(g.player.rep)}). ${rankPerks(rk).join('. ')}.`,
    epics: tr('Les objets épiques distribués depuis le début du raid, et ceux qui te sont revenus.'),
  };
}

/** The block of a run on the tracker: its width and its lines (ui/hud.ts renderTracker writes them). */
export function runTracker(g: Game, r: Run): { width: number; html: string } {
  const rr = r.raid;
  const tips = runTrackerTips(g, r);
  const P = CONFIG.loot;
  const fights = r.map.route.filter((n) => n.t === 'pack' || n.t === 'boss');
  const bosses = r.map.route.filter((n) => n.t === 'boss');
  const list = bosses.map((b) => `${b.cleared ? '✓ ' : ''}${b.name ?? ''}`).join(', ');
  const bossesDown = rr ? rr.down.length : bosses.filter((b) => b.cleared).length;
  const nextBoss = bosses.find((b) => !b.cleared);
  // A raid encounter fought together goes by its name (The Four Horsemen), not its first boss's.
  const nextEnc = nextBoss ? encounterAt(r, nextBoss) : null;
  const nextName = nextEnc && nextEnc.nodes.length > 1 ? nextEnc.def.name : nextBoss?.name ?? '';
  const node = r.fight?.node;
  // The tries are the fight's: a raid's boss has its own count, any other fight the dungeon's.
  const tries = rr && node?.t === 'boss' ? CONFIG.raid.tries : CONFIG.dungeon.tries;
  const showPatience = !rr || rr.rule === 'master';
  const pc = r.patience > 60 ? GREEN : r.patience > 30 ? '#e6a23c' : '#e0564a';
  // The group's mood: « soudé » while patience holds (a dungeon's: sim/run.ts), and whether the prime still waits at the chest.
  const primeOn = r.patience >= P.prime.patience && !r.abuses;
  const rk = repRank(g.player.rep);
  const rule = rr?.rule === 'dkp' ? `${tr`DKP`} <b style="color:${GOLD}">${thousands(g.player.dkp)}</b>` : tr('maître du butin');
  const lines = [
    line('h', rr ? tr('Raid') : r.others.length ? tr`Donjon (${5 + r.others.length})` : tr('Donjon'), tips.title, 'font-size:14px'),
    rr ? '' : line('ti', tr`Combats ${fights.filter((n) => n.cleared).length}/${fights.length}`, tips.fights),
    line('ti', tr`Boss ${bossesDown}/${rr ? foughtBosses(rr.def) : bosses.length}`, `${list}. ${tips.boss}`),
    nextBoss ? line('ob', esc(nextName), tips.wipes, `color:${GOLD}`) : '',
    r.att && r.mode !== 'done' ? line('ob', tr`essai ${r.att + 1}/${tries}`, tips.wipes, 'color:#ff9a7a') : '',
    rr && node?.t === 'pack' && !node.cleared ? line('ob', tr`${esc(node.name ?? '')} : ${packCount(node)} encore debout`, tips.pack) : '',
    r.mode === 'rest' ? line('ob', rr ? tr('Le raid se repose') : tr('Le groupe se repose'), tips.rest, 'color:#7fe07f') : '',
    // A faction quartermaster the group has walked to (#516): his page opens from this line until the run ends.
    quartermastersHere(g).length ? `<div class="ob" data-act="runPage" data-stip="${esc(tr`${quartermasterNames(g)} : sa page (Émissaire) : ses biens, ses remises. Elle reste là jusqu’à la fin de la sortie.`)}" style="color:${GOLD};cursor:pointer">${tr`Émissaire : ${esc(quartermasterNames(g))}`}</div>` : '',
    line('ti', tr`Temps ${fmtT(r.el)}`, undefined, 'margin-top:4px'),
    line('ti', tr`Wipes ${r.wipes}`, tips.wipes),
    rr ? line('ti', tr`Préparation ${Math.round(rr.readiness.score * 100)} %`, tips.readiness) : '',
    rr ? line('ti', tr`Butin : ${rule}`, tips.rule, 'margin-top:4px') : '',
    showPatience ? line('ti', `${tr`Patience`} <b style="color:${pc}">${Math.round(r.patience)}</b>`, tips.patience) : '',
    showPatience ? line('bar', `<i style="width:${r.patience}%;background:${pc}"></i>`, tips.patience) : '',
    !rr && r.patience >= P.cohesion.at ? line('ti', tr('Groupe soudé'), tips.cohesion, `color:${GREEN}`) : '',
    rr ? '' : line('ti', primeOn ? tr('Prime en vue') : tr('Prime perdue'), tips.prime, `color:${primeOn ? 'var(--gold)' : '#5d6580'}`),
    rr ? '' : line('ti', `${tr`Rép.`} <b style="color:${RANK_COLOR[rk.id]}">${rk.name}</b>`, tips.rep),
    rr?.epics.length ? line('ti', tr`Épiques ${rr.epics.length} (${rr.epics.filter((e) => e.who === ME).length} pour toi)`, tips.epics) : '',
  ];
  return { width: rr ? 150 : 124, html: lines.join('') };
}
