import { pl, tr } from '../i18n/index.ts';
import { zoneById } from '../content/index.ts';
import type { Content, ProfessionId } from '../content/types.ts';
import { toSave } from '../save/migrate.ts';
import type { SaveV4 } from '../save/schema.ts';
import { CONFIG } from '../sim/config.ts';
import { Game } from '../sim/game.ts';
import { hourText, weekdayText } from '../sim/calendar.ts';
import { nightTops } from '../sim/bg/night.ts';
import { beginCatchUp, endCatchUp, offlineSeed, playCatchUp, type CatchUpRun, type OfflineReport } from '../sim/offline.ts';
import { nextGoals, type Goal } from '../sim/goals.ts';
import { recipeById } from '../sim/crafting.ts';
import { ofName } from '../sim/reputation.ts';
import { townById } from '../sim/towns.ts';
import { nightTown } from '../sim/zone/walk.ts';
import { outingSave } from '../sim/resume.ts';
import { durationText, money, thousands, type Seg } from '../sim/text.ts';
import type { Item, Quality } from '../sim/types.ts';
import { hideBoot } from './boot.ts';
import { $, coins, esc, link, QC, segsHtml } from './kit.ts';
import { thisWeek } from './raid.ts';
import { nightFeatWords, raidMissReason, raidReportLines } from './calendar-model.ts';
import { bindTip, hideTip } from './tooltip.ts';
import { travelLines } from './offline-travel.ts';
import { renderTown } from './town.ts';
import type { App } from './types.ts';
import { showWin } from './windows.ts';

/*
 * The offline catch-up on screen (sim/offline.ts plays it): at boot, from the save's `savedAt`, on a game of its own made
 * from the save (its seed derived from the session's), whose save the live game then starts from; and when a hidden tab
 * comes back (the hide time kept by ui/app.ts), on the live game itself. Either way in slices of a few milliseconds
 * between two tasks, with a progress bar (« Rattrapage : 3 h 12 / 8 h »): the zone plays ≈ 25-40 h of game time a
 * second, so an 8 h absence is a fraction of a second and needs no worker. Then the summary (« Pendant ton absence »).
 */

/** Wall-clock ms of compute per slice before the page gets a turn (a paint, an input). */
const BUDGET_MS = 24;
/** Game ms a call to playCatchUp plays (one of its slices). */
const STEP_MS = 60_000;

/** The absence a save's timestamp measures (0: unknown, or a clock that went back). */
export const absence = (savedAt: number, now: number): number => (savedAt > 0 && now > savedAt ? now - savedAt : 0);

/** « 3 h 12 », « 45 min », « 8 h »: the progress bar's clock (to the minute, unlike durationText's five). */
export function hm(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 60) return tr`${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** « Soirée JcJ : Arathi Basin (2/3) » or « Soirée de raid : Molten Core (1/2) » during the nights phase, the road's clock before. */
export const progressText = (run: CatchUpRun): string =>
  run.phase === 'nights' && run.nightNow
    ? tr`${run.nightNow.kind === 'raid' ? tr('Soirée de raid') : tr('Soirée JcJ')} : ${run.nightNow.name} (${run.nightNow.i}/${run.nightNow.n})`
    : tr`Rattrapage : ${hm(run.played)} / ${hm(run.total)}`;
export const progressPct = (run: CatchUpRun): string => (run.phase === 'nights' ? '100%' : `${((run.played / Math.max(1, run.total)) * 100).toFixed(1)}%`);

/** Plays the catch-up to its end, a budget of compute at a time, with its progress bar in the veil (left on screen). */
export async function playWithProgress(run: CatchUpRun): Promise<void> {
  await playRun(run);
}

async function playRun(run: CatchUpRun): Promise<void> {
  const v = $('veil');
  v.innerHTML = `<div class="prop offl oprog"><div class="h" style="text-align:center;font-size:18px">${tr`Pendant ton absence…`}</div><div class="otxt" id="oftxt">${progressText(run)}</div><div class="bar" style="height:8px;margin:8px 0 2px"><i id="ofbar" style="width:${progressPct(run)};background:#e8b84a"></i></div></div>`;
  v.hidden = false;
  for (;;) {
    const t0 = performance.now();
    let done = false;
    while (!done && performance.now() - t0 < BUDGET_MS) done = playCatchUp(run, STEP_MS);
    const txt = document.getElementById('oftxt');
    const bar = document.getElementById('ofbar');
    if (txt) txt.textContent = progressText(run);
    if (bar) bar.style.width = progressPct(run);
    if (done) return;
    await new Promise((r) => setTimeout(r, 0));
  }
}

/**
 * The catch-up at boot: a game of its own from the save (the session's seed made into its own, sim/offline.ts
 * offlineSeed), played with its progress bar, and the save it ends with. Null when the absence is too short.
 */
export async function bootCatchUp(save: SaveV4, content: Content, seed: number, away: number): Promise<{ save: SaveV4; report: OfflineReport } | null> {
  if (away < CONFIG.offline.minMs) return null;
  const g = new Game({ seed: offlineSeed(seed), save, content });
  const run = beginCatchUp(g, away, { since: save.savedAt, weekId: thisWeek() });
  if (!run) return null;
  hideBoot();
  await playWithProgress(run);
  const report = endCatchUp(run);
  return { save: toSave(g.player, outingSave(g), save.savedAt), report };
}

/* ---------- the summary ---------- */

const QUALITY_WORDS: Record<Quality, [string, string]> = {
  gray: [tr('gris'), tr('gris')],
  white: [tr('blanc'), tr('blancs')],
  green: [tr('vert'), tr('verts')],
  blue: [tr('bleu'), tr('bleus')],
  purple: [tr('épique'), tr('épiques')],
};
const QUALITY_ORDER: readonly Quality[] = ['purple', 'blue', 'green', 'white', 'gray'];

const plural = (n: number, one: string, many: string): string => `${thousands(n)} ${pl(n) ? many : one}`;

/** « 1 bleu, 3 verts »: the items kept, the best qualities first. */
function itemsText(r: OfflineReport): string {
  return QUALITY_ORDER.filter((q) => r.items[q] > 0)
    .map((q) => `<span style="color:${QC[q]}">${r.items[q]} ${QUALITY_WORDS[q][r.items[q] > 1 ? 1 : 0]}</span>`)
    .join(', ');
}

/** What each gathering profession counts, one and many: the veins mined, the herbs picked, the corpses skinned. */
const GATHER_WORDS: Record<ProfessionId, [string, string]> = {
  mining: [tr('filon'), tr('filons')],
  herbalism: [tr('plante'), tr('plantes')],
  skinning: [tr('dépouille'), tr('dépouilles')],
};

/** « Minage 37 → 52 (14 filons), Dépeçage 41 (3 dépouilles) »: the professions used or risen in, as the window's line. */
function professionsText(r: OfflineReport): string {
  return r.professions
    .map((x) => {
      const skill = x.to > x.from ? `${x.from} → <b style="color:var(--gold)">${x.to}</b>` : `${x.to}`;
      return `${esc(x.name)} ${skill}${x.gathers ? ` (${plural(x.gathers, ...GATHER_WORDS[x.id])})` : ''}`;
    })
    .join(', ');
}

/** « Arcanite Bar (Thalorik) livrée ; Flask of the Titans (Bouclidur) prête, à retirer en ville » : the guild crafters' orders the absence moved. */
export function ordersText(content: Content, r: OfflineReport, html = true): string {
  const word = { done: tr('livrée'), ready: tr('prête, à retirer en ville'), back: tr('annulée, réactifs rendus') } as const;
  const e = html ? esc : (x: string): string => x;
  return r.orders.map((o) => `${e(recipeById(content, o.recipe)?.name ?? o.recipe)} (${e(o.member)}) ${word[o.state]}`).join(tr(' ; '));
}

const zoneName = (app: App, id: string): string => zoneById(app.game.content, id)?.name ?? id;

/** The line under the Quêtes cell: the outings, the deaths, and the retreats when there were any. */
export function outingsNote(r: OfflineReport): string {
  const parts = [plural(r.outings, tr('sortie'), tr('sorties')), r.deaths ? plural(r.deaths, tr('mort'), tr('morts')) : tr('aucune mort')];
  if (r.retreats > 0) parts.push(plural(r.retreats, tr('retraite'), tr('retraites')).replace(' ', '\u00a0'));
  return parts.join(' · ');
}

/** « JcJ : 3 combats · 2 victoires honorables · 1 mort »: the road's player fights of the absence. */
export function pvpText(r: OfflineReport): string {
  const parts = [plural(r.pvp.fights, tr('combat'), tr('combats')), r.pvp.hks ? plural(r.pvp.hks, tr('victoire honorable'), tr('victoires honorables')) : tr('aucune victoire honorable')];
  if (r.pvp.honor) parts.push(tr`${thousands(r.pvp.honor)} honneur`);
  if (r.pvp.deaths) parts.push(plural(r.pvp.deaths, tr('mort'), tr('morts')));
  return tr`JcJ : ${parts.join(' · ')}`;
}

/** « 14 terminés, 1 abandonné · 3 wipes » then the dungeons by name: the runs of the absence. */
export function dungeonsText(r: OfflineReport): { head: string; names: string } {
  const d = r.dungeons;
  const runs = [d.done ? `${d.done} ${d.done > 1 ? tr('terminés') : tr('terminé')}` : '', d.gaveUp ? plural(d.gaveUp, tr('abandonné'), tr('abandonnés')) : '', d.kicked ? plural(d.kicked, tr('exclusion'), 'exclusions') : ''].filter(Boolean);
  const names = [...d.names].sort((a, b) => b.n - a.n).map((x) => `${esc(x.name)} ×${x.n}`).join(', ');
  return { head: `${runs.join(', ')}${d.wipes ? ` · ${plural(d.wipes, 'wipe', 'wipes')}` : ''}`, names };
}

/** The names a night's summary cuts its « Présents » list at. */
const CAME_SHOWN = 6;

/**
 * A night of the report as the summary's block (plain text, French, one string a line): its title, the matches, the honor, the renown with
 * the two tops, the members who came (cut at six, the whole list is on the calendar's past day).
 */
export function nightBlockLines(n: OfflineReport['nights'][number], heroName: string): string[] {
  const r = n.result;
  if (r.raid) {
    const rr = r.raid;
    return [
      tr`Soirée de raid : ${n.name}, ${weekdayText(n.at, n.tz)} ${hourText(n.at, n.tz)}`,
      ...raidReportLines(r, { repair: money(rr.repair) }),
      tr`Présents : ${rr.came.length} + ${plural(rr.strangers, tr('inconnu'), tr('inconnus'))}`,
      rr.why === 'absence' ? tr('Reprise possible cette semaine') : tr('Verrou : jusqu’à la semaine prochaine'),
    ];
  }
  const tops = nightTops(r, heroName);
  const top = (t: { name: string; n: number } | null): string => (t ? `${t.name} (${thousands(t.n)})` : '—');
  const lost = r.matches - r.wins;
  const names = r.came.slice(0, CAME_SHOWN).map((c) => c.name).join(', ');
  return [
    tr`Soirée JcJ : ${n.name}, ${weekdayText(n.at, n.tz)} ${hourText(n.at, n.tz)}`,
    `${plural(r.matches, 'match', tr('matchs'))} · ${plural(r.wins, tr('victoire'), tr('victoires'))}, ${plural(lost, tr('défaite'), tr('défaites'))}`,
    tr`Honneur ${thousands(r.honor)} · ${plural(r.hks, tr('victoire honorable'), tr('victoires honorables'))} · ${plural(r.marks, tr('marque'), tr('marques'))}`,
    tr`Renommée ${r.renown > 0 ? '+' : ''}${thousands(r.renown)} · Coups fatals : ${top(tops.kills)} · ${nightFeatWords(n.bg)[0]} : ${top(tops.bases)}`,
    ...(r.came.length ? [tr`Présents (${r.came.length}) : ${names}${r.came.length > CAME_SHOWN ? '…' : ''}`] : []),
  ];
}

/** The chat's one gold line about the absence. */
export function offlineChat(r: OfflineReport, content?: Content): Seg[] {
  const kills = r.rares.reduce((s, x) => s + x.kills, 0);
  const raidNights = r.nights.filter((n) => n.result.raid).length;
  const bgNights = r.nights.length - raidNights;
  const parts = [
    r.xp > 0 ? tr`+${thousands(r.xp)} XP` : '',
    r.level.to > r.level.from ? tr`niveau ${r.level.to}` : '',
    r.gold.net ? `${r.gold.net > 0 ? '+' : '−'}${money(Math.abs(r.gold.net))}` : '',
    r.quests ? plural(r.quests, tr('quête'), tr('quêtes')) : '',
    kills ? plural(kills, 'rare', 'rares') : '',
    r.dungeons.runs ? plural(r.dungeons.runs, tr('donjon'), tr('donjons')) : '',
    bgNights ? plural(bgNights, tr('soirée JcJ'), tr('soirées JcJ')) : '',
    raidNights ? plural(raidNights, tr('soirée de raid'), tr('soirées de raid')) : '',
  ].filter(Boolean);
  const capped = r.capped ? tr` (plafonné à ${durationText(CONFIG.offline.capMs)})` : '';
  const lines = [tr`Pendant ton absence (${durationText(r.absent)})${capped} : ${parts.length ? parts.join(', ') : tr('rien de notable')}.`];
  if (content && r.orders.length) lines.push(tr`Commandes : ${ordersText(content, r, false)}.`);
  return lines;
}

/** The map order of the absence (issue #500): how it ended, or that it is still pending; null when none was pending. */
export function orderLine(r: OfflineReport): string | null {
  const o = r.order;
  if (!o.given) return null;
  switch (o.ended) {
    case 'done': return tr`Ordre terminé : ${o.given}`;
    case 'cancel': return tr`Ordre annulé : ${o.given}`;
    case 'deaths': return tr`Ordre abandonné : ${CONFIG.zone.death.outingMax} morts (${o.given})`;
    case 'stuck': return tr`Ordre abandonné : rien ne progresse (${o.given})`;
    case 'failed': return tr`Ordre abandonné : quête abandonnée (${o.given})`;
    default: return tr`Ordre en cours : ${o.given}`;
  }
}

/** The outings of the absence by cause (#481): « 4 sorties finies : 2 sacs pleins, 1 objectif atteint », the routes that fell back to a grind, the quests handed in. */
export function outingLines(r: OfflineReport): string[] {
  const WORDS: Array<[keyof OfflineReport['ends'], string]> = [['goal', tr('objectif atteint')], ['full', tr('sacs pleins')], ['out', tr('provisions épuisées')], ['worn', tr('équipement usé')], ['hearth', tr('pierre de foyer')], ['stuck', tr('itinéraire bloqué')], ['dry', tr('rien à faire au journal')]];
  const ends = WORDS.filter(([k]) => r.ends[k] > 0).map(([k, w]) => `${r.ends[k]} ${w}`);
  const out: string[] = [];
  if (ends.length) out.push(tr`Sorties finies : ${ends.join(', ')}.`);
  const fell = [r.fell.dry ? tr`${plural(r.fell.dry, tr('sortie'), tr('sorties'))} en chasse faute de quête` : '', r.fell.stuck ? tr`${plural(r.fell.stuck, tr('itinéraire bloqué'), tr('itinéraires bloqués'))}, repris en chasse` : ''].filter(Boolean);
  if (fell.length) out.push(`${fell.join(tr(' ; '))}.`);
  if (r.handedIn > 0) out.push(tr`${plural(r.handedIn, tr('quête rendue'), tr('quêtes rendues'))} en chemin.`);
  return out;
}

/** The summary in the veil, in the dialog's skin like the proposal's; « Continuer » calls `close`. */
export function showOfflineSummary(app: App, r: OfflineReport, close: () => void): void {
  const g = app.game;
  hideTip();
  const cap = CONFIG.levels.max;
  const capText = durationText(CONFIG.offline.capMs);
  const xpCell =
    r.level.from >= cap
      ? `<div>${tr`Niveau`}<b>${cap}</b><small>${tr`niveau maximum`}</small></div>`
      : `<div>${tr`Expérience`}<b>${tr`+${thousands(r.xp)} XP`}</b><small>${r.level.to > r.level.from ? tr`niveau ${r.level.from} → ${r.level.to}` : tr`niveau ${r.level.to}`}</small></div>`;
  const spent = [tr`gagné ${coins(r.gold.earned)}`, r.gold.supplies ? tr`provisions −${coins(r.gold.supplies)}` : '', r.gold.repairs ? tr`réparations −${coins(r.gold.repairs)}` : ''].filter(Boolean);
  const goldCell = `<div>${tr`Or`}<b>${r.gold.net >= 0 ? '+' : '−'}${coins(Math.abs(r.gold.net))}</b>${spent.map((s) => `<small class="onw">${s}</small>`).join('')}</div>`;
  const questCell = `<div>${tr`Quêtes`}<b>${thousands(r.quests)}</b><small>${outingsNote(r)}</small></div>`;
  const lines: string[] = [];
  const items = itemsText(r);
  lines.push(items ? `<div>${tr`Objets gardés : ${items}${r.best ? ` ${tr`· le meilleur :`} <span class="obest" tabindex="0">${link(r.best)}</span>` : ''}`}</div>` : '<div class="omut">' + tr('Aucun objet à garder.') + '</div>');
  for (const l of outingLines(r)) lines.push(`<div>${esc(l)}</div>`);
  const ord = orderLine(r);
  if (ord) lines.push(`<div>${esc(ord)}</div>`);
  if (r.dungeons.runs > 0) {
    const t = dungeonsText(r);
    lines.push(`<div>${tr`Donjons : ${t.head}`}<br><span class="omut">${t.names}</span></div>`);
  }
  if (r.dungeons.rollsLapsed > 0) {
    lines.push(`<div class="orolls">${plural(r.dungeons.rollsLapsed, tr('jet sans réponse, passé'), tr('jets sans réponse, passés'))}. <button class="btn" data-rolls="1">${tr`Régler les jets`}</button></div>`);
  }
  if (r.rares.length) lines.push(`<div>${tr`Rares abattus : ${r.rares.map((x) => `${esc(x.name)}${x.kills > 1 ? ` ×${x.kills}` : ''}`).join(', ')}`}</div>`);
  for (const f of r.reputation) lines.push(`<div>${tr`Réputation : +${thousands(f.gained)} auprès ${esc(ofName(f.name))} (`}<b style="color:${f.up ? 'var(--gold)' : 'inherit'}">${esc(f.rank)}</b>)</div>`);
  if (r.professions.length) lines.push(`<div>${tr`Métiers : ${professionsText(r)}`}</div>`);
  if (r.orders.length) lines.push(`<div>${tr`Commandes : ${ordersText(g.content, r)}`}</div>`);
  for (const l of r.settled) lines.push(`<div class="ohonor">${esc(l)}</div>`);
  if (r.pvp.fights > 0) lines.push(`<div>${pvpText(r)}</div>`);
  if (r.pet && r.pet.to > r.pet.from) lines.push(`<div>${tr`Ton familier est passé du niveau ${r.pet.from} au niveau ${r.pet.to}.`}</div>`);
  if (r.members.length) {
    const who = g.player.guild.founded ? tr('Ta guilde') : tr('Ta future guilde');
    const shown = r.members.slice(0, 6).map((m) => `${esc(m.name)} ${m.from} → ${m.to}`).join(', ');
    lines.push(tr`<div>${who} : +${plural(r.memberLevels, tr('niveau'), tr('niveaux'))} (${shown}${r.members.length > 6 ? '…' : ''})</div>`);
  }
  for (const x of r.poached) lines.push(`<div>${x.outcome === 'left' ? tr`${esc(x.name)} a rejoint « ${esc(x.guild)} ».` : tr`${esc(x.name)} a reçu une offre de « ${esc(x.guild)} » et reste.`}</div>`);
  for (const m of r.missed) {
    const why = m.kind === 'raid' && m.block ? ` (${raidMissReason(m.block)})` : '';
    lines.push(`<div>${tr`Calendrier : ${esc(m.name)}, ${m.repeat && m.n > 1 ? tr('chaque ') : ''}${weekdayText(m.at, m.tz)} ${hourText(m.at, m.tz)} (heure réelle) : ${m.kind === 'raid' && m.block ? tr('manquée') : tr('manqué')}${m.repeat && m.n > 1 ? ` ×${m.n}` : ''}${esc(why)}`}</div>`);
  }
  if (r.zone.to !== r.zone.from) lines.push(`<div>${tr`Tu es maintenant à ${esc(zoneName(app, r.zone.to))}.`}</div>`);
  // The travel of the absence (zone changes, flights and crossings, fares, flight masters learned): what the planner did meanwhile, so that the new zone is no surprise.
  const trav = travelLines(r.travel);
  if (trav.length) lines.push(`<div class="otravel">${trav.map((l) => esc(l)).join('<br>')}</div>`);
  const grey = greyLine(app, r);
  if (grey) lines.push(grey);
  if (r.leftQueue && r.dungeons.runs === 0) lines.push('<div class="omut">' + tr('Tu as quitté la file d’attente : pas de donjon en ton absence.') + '</div>');
  for (const n of [...r.nights].sort((a, b) => a.at - b.at)) {
    const [head, ...rest] = nightBlockLines(n, g.player.name).map(esc);
    // A raid night's hero pieces, as item links under the loot line (an id the content lacks is skipped).
    const mine = (n.result.raid?.mine ?? []).map((id) => g.content.items[id]).filter((it): it is Item => !!it);
    if (mine.length) {
      const at = rest.findIndex((l) => l.startsWith(tr('Butin')));
      rest.splice(at + 1, 0, tr`Pour toi : ${mine.map((it) => link(it)).join(' ')}`);
    }
    lines.push(`<div class="onight"><b>${head}</b>${rest.map((l) => `<span>${l}</span>`).join('')}</div>`);
  }
  const hl = r.highlights.length ? `<div class="h">${tr`Moments forts`}</div><div class="ohl">${r.highlights.map((s) => `<div>${segsHtml(s)}</div>`).join('')}</div>` : '';
  const capLine = r.capped ? `<div class="ocap">${tr`Rattrapage plafonné à ${capText} : ton aventure n’a continué que ${capText} sur les ${durationText(r.absent)} de ton absence.`}</div>` : '';
  const goals = nextGoals(g, thisWeek());
  const todo = goals.length
    ? `<div class="h ogh">${tr`À faire maintenant`}</div><div class="ogoals">${goals.map((x, i) => `<div class="ogoal" data-gid="${x.id}"><span>${esc(x.text)}</span><button class="btn" data-goal="${i}">${esc(x.label)}</button></div>`).join('')}</div>`
    : '';
  const v = $('veil');
  // The goals and « Continuer » stay in view however long the report runs: only the report scrolls.
  v.innerHTML = `<div class="prop offl" id="offsum"><div class="obody"><div class="h" style="text-align:center;font-size:22px">${tr`Pendant ton absence (${durationText(r.absent)})`}</div>
<div class="osub">${tr`Ton aventure a continué : ${esc(zoneName(app, r.zone.from))}${r.zone.to !== r.zone.from ? tr` puis ${esc(zoneName(app, r.zone.to))}` : ''}. ${r.nights.some((n) => n.result.raid) ? '' : r.dungeons.runs > 0 ? tr('Pas de raid en ton absence.') : tr('Pas de donjon ni de raid en ton absence.')}`}</div>${capLine}
<div class="stats">${xpCell}${goldCell}${questCell}</div><div class="olines">${lines.join('')}</div>${hl}</div>
<div class="ofoot">${todo}<div style="display:flex;justify-content:center;margin-top:12px"><button class="btn red" id="offgo">${tr`Continuer`}</button></div></div></div>`;
  v.hidden = false;
  const best = v.querySelector<HTMLElement>('.obest');
  if (best && r.best) bindTip(g, best, r.best);
  const done = (): void => {
    hideTip();
    close();
  };
  $('offgo').onclick = done;
  const rolls = v.querySelector<HTMLElement>('[data-rolls]');
  if (rolls) {
    rolls.onclick = () => {
      done();
      app.ui.advTab = 'rules';
      showWin(app, 'wAdv');
    };
  }
  v.querySelectorAll<HTMLElement>('[data-goal]').forEach((b) => {
    b.onclick = () => {
      done();
      goToGoal(app, goals[Number(b.dataset.goal)]);
    };
  });
  // The grey zone's line switches auto-travel on where it stands: the summary stays open, the button says it is done.
  const travel = v.querySelector<HTMLButtonElement>('[data-autotravel]');
  if (travel) {
    travel.onclick = () => {
      app.send({ type: 'setAutoTravel', on: true });
      travel.disabled = true;
      travel.textContent = tr('Voyage automatique activé');
    };
  }
}

/** The shortest grey time the summary names (#97): under it, the hero only just outgrew the zone. */
const GREY_MIN_MS = 60_000;

/**
 * The line of a zone that was grey to the hero for part of the absence (#97, the owner 2026-11-13): its name, the time, almost no XP; with
 * auto-travel off, that it would have moved them on, and a button that switches it on (« Voyager automatiquement vers la meilleure zone »).
 */
function greyLine(app: App, r: OfflineReport): string {
  if (r.grey.ms < GREY_MIN_MS || !r.grey.zone) return '';
  const head = tr`${esc(zoneName(app, r.grey.zone))} était grise pour toi pendant ${durationText(r.grey.ms)} : presque pas d’expérience.`;
  if (app.game.settings.autoTravel) return `<div class="ogrey">${head}</div>`;
  const taken = app.game.player.gender === 'f' ? tr('emmenée') : tr('emmené');
  return `<div class="ogrey">${tr`${head} Le voyage automatique t’aurait ${taken} plus loin.`} <button class="btn" data-autotravel="1">${tr`Activer le voyage automatique`}</button></div>`;
}

/** A goal's button: the Town's tab (the group goes home for it, or the window that is already open changes page), or a window. */
function goToGoal(app: App, goal: Goal): void {
  const to = goal.to;
  if (to.kind === 'town') {
    const at = to.town ? townById(app.game.content, to.town) : null;
    if (app.game.zone.shop && (!at || nightTown(app.game)?.id === at.id)) {
      app.ui.townTab = to.tab;
      renderTown(app);
    } else if (at) {
      // The quartermaster's page is not home's (#516): the player's click is the order to his town or outpost; the page opens on arrival.
      app.ui.townTab = to.tab;
      app.send({ type: 'mapOrder', order: { kind: 'town', zone: at.zone, at: [at.at[0], at.at[1]], town: at.id } });
    } else app.send({ type: 'goTown', tab: to.tab });
  } else if (to.kind === 'guild') {
    app.ui.guildTab = to.tab;
    showWin(app, 'wGuild');
  } else if (to.kind === 'finder') {
    app.ui.cat = 'dj';
    showWin(app, 'wLfg');
  } else showWin(app, 'wChar');
}
