import { tr } from '../i18n/index.ts';
import { type Art } from '../assets/index.ts';
import { heroFace } from '../render/monsters.ts';
import { classColor } from '../content/index.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { nextRank } from '../sim/guild.ts';
import { className, mateLook, raceById, raceName } from '../sim/hero.ts';
import { recommendedGs } from '../sim/levels.ts';
import { isGoodTrait, type ContactSave, type FormerSave } from '../sim/types.ts';
import { columnHeads, footButtons, rowGlow, scrollPart, type FootButton } from './frame.ts';
import { at, ceilingWord, classMedal, esc, gsColor, imPx, MASTERY_TIP, masteryShown } from './kit.ts';
import { activeProfession, contactProfile, declineReason, formerProfile, gsOf, professionFilter, professionIds, renownCard, type Entry } from './profile.ts';
import { sortRows } from './sort.ts';
import type { App, RecruitSortCol } from './types.ts';

/*
 * The guild window's « Recrutement » tab: under the column headers the applicants (people looking for a guild, who say yes)
 * and the contacts (guildless people the hero played with, the most recent first), the picked one's profile in the pane
 * (where they met, their gear, their mastery, their tags, the verdict: ui/profile.ts contactProfile) or the renown's card,
 * the next rank's ceiling in the info box and « Inviter », « Oublier », « Inspecter », « Fermer » along the foot. Before the
 * charter the tab exists too (only contacts; a recruit joins the guild-to-be). A person's look, gear and score are read from their
 * name and tags, never stored (sim/mate-gear.ts peekGear, as Inspect does).
 */

function row(g: Game, e: Entry, sel: string | null): string {
  const c = e.c;
  const look = mateLook(g.content, g.player.race, c.name, c.cls);
  const race = raceById(g.content, look.race);
  const gs = gsOf(g, c);
  const rec = recommendedGs(c.level);
  const why = declineReason(g, e);
  const col = classColor(g.content, c.cls);
  const good = c.known.some(isGoodTrait);
  const star = good ? `<span class="gtr" title="${esc(c.known.map((t) => g.content.traits[t]).join(', '))}">${imPx('raidStar')}</span>` : '';
  const tip = why ?? (e.applicant ? tr('Candidat : dit oui.') : e.former ? tr('Ancien membre') : tr('Contact'));
  return (
    `<button class="grow rrow${c.name === sel ? ' on' : ''}${why ? ' no' : ''}" data-rsel="${esc(c.name)}" title="${esc(tip)}">${rowGlow()}` +
    `<span class="gn">${why ? '<span class="gx">✗</span>' : ''}<img class="por" src="${heroFace(g.content, { race: look.race, cls: c.cls, gender: look.gender })}" alt="" title="${race ? esc(raceName(race, look.gender)) : ''}"><b style="color:${col}">${esc(c.name)}</b>${star}</span>` +
    `<span class="gc">${classMedal(g.content, c.cls, look.gender, 12)}${esc(className(g.content, c.cls, look.gender))}</span>` +
    `<span class="gl">${c.level}</span><span class="gl"><span style="color:${gsColor(gs, rec)}">${gs}</span></span>` +
    // A former member keeps the evaluation they had: its word or number, else « ? ».
    `<span class="gl" title="${esc(MASTERY_TIP)}">${e.former ? masteryShown(c, (c as FormerSave).insight ?? 0).cell : '?'}</span></button>`
  );
}

/** The tab's column headers: label, share of the width, tooltip, sort key (the mastery is « ? » for everyone here: nothing to sort by). */
const COLUMNS: ReadonlyArray<readonly [label: string, share: number, tip: string | undefined, key: RecruitSortCol | null]> = [
  [tr('Nom'), 0.31, undefined, 'name'],
  [tr('Classe'), 0.24, undefined, 'cls'],
  [tr('Niv.'), 0.1, undefined, 'level'],
  [tr('Équip.'), 0.13, undefined, 'gs'],
  [tr('Maîtrise'), 0.22, MASTERY_TIP, null],
];

const section = (text: string): string => `<div class="gsec">${text}</div>`;

/** The tab's list, pane, info box and foot buttons on the guild frame (the chrome and the head band are guildFramed's). */
export function guildRecruitBody(app: App, f: Art): { body: string; foot: string } {
  const g = app.game;
  const gd = g.player.guild;
  const A = f.areas;
  const sort = app.ui.recruitSort;
  // The groups stay apart (the candidates first), each sorted within itself; unsorted, the contacts are the most recent first.
  const key = (e: Entry, col: RecruitSortCol): string | number =>
    col === 'name' ? e.c.name : col === 'cls' ? className(g.content, e.c.cls, mateLook(g.content, g.player.race, e.c.name, e.c.cls).gender) : col === 'level' ? e.c.level : gsOf(g, e.c);
  const everyone = [...(gd.founded ? gd.applicants : []), ...gd.contacts, ...gd.former];
  const prof = activeProfession(g, everyone, app.ui.guildProf);
  const has = (c: ContactSave): boolean => !prof || professionIds(g, c).includes(prof);
  const apps: Entry[] = sortRows(gd.founded ? gd.applicants.filter(has).map((c) => ({ c, applicant: true })) : [], sort, key);
  const cons: Entry[] = sortRows([...gd.contacts].reverse().filter(has).map((c) => ({ c, applicant: false })), sort, key);
  const formers: Entry[] = sortRows(gd.former.filter(has).map((c) => ({ c, applicant: false, former: true })), sort, key);
  const out = everyone.length - (apps.length + cons.length + formers.length);
  const sel = [...apps, ...cons, ...formers].find((e) => e.c.name === app.ui.recruitSel) ?? null;
  const AP = CONFIG.guild.applicants;
  const inMin = Math.max(1, Math.ceil(gd.applicantsIn / 60000));
  const list =
    (gd.founded ? section(tr`Candidats (${apps.length}/${AP.max})${apps.length < AP.max ? tr` · d’autres dans ${inMin} min` : ''}`) + apps.map((e) => row(g, e, sel?.c.name ?? null)).join('') : '') +
    section(tr`Contacts (${cons.length}/${CONFIG.guild.contacts.max})`) +
    (cons.length ? cons.map((e) => row(g, e, sel?.c.name ?? null)).join('') : '<div class="gnone">' + tr('Aucun contact encore : les joueurs croisés en donjon ou sur la route s’ajoutent ici.') + '</div>') +
    (formers.length ? section(tr`Anciens membres (${formers.length}/${CONFIG.guild.former.max})`) + formers.map((e) => row(g, e, sel?.c.name ?? null)).join('') : '');

  const rules = `<div class="prule"></div><div class="pblock"><div class="pdim">${tr`Les candidats disent oui ; un contact peut refuser, et on ne le redemande pas tout de suite.`}</div><div class="pdim">${tr`Avant la charte, une recrue signera ta charte ; ensuite elle est d’abord à l’essai.`}</div></div>`;
  const pane = sel ? (sel.former ? formerProfile(g, sel.c as FormerSave) : contactProfile(g, sel)) : renownCard(g) + rules;

  const n = nextRank(g);
  const first = n ? tr`Prochain rang, ${esc(n.name)} : elle attirera des joueurs jusqu’à « ${ceilingWord(n.mastery)} ».` : tr('Rang le plus haut.');
  const hint = gd.founded ? tr('Un candidat dit oui ; un contact peut refuser, et on ne le redemande pas tout de suite.') : tr('Avant la charte, une recrue signera ta charte.');

  const none = tr('Choisis d’abord quelqu’un dans la liste.');
  const refusal = sel ? declineReason(g, sel) : null;
  const nm = esc(sel?.c.name ?? '');
  const buttons: FootButton[] = [
    [sel?.former ? (gd.founded ? tr('Réinviter à l’essai') : tr('Recruter')) : gd.founded ? tr('Inviter à l’essai') : tr('Inviter'), sel ? `data-invite="${nm}"` : '', sel ? (refusal ?? '') : none],
    [tr('Oublier'), sel ? `data-forget="${nm}"` : '', sel ? '' : none],
    [tr('Inspecter'), sel ? `data-inspect="${nm}"` : '', sel ? '' : none],
    [tr('Fermer'), 'data-close="wGuild"'],
  ];
  return {
    body:
      columnHeads(A.cols, COLUMNS.map(([label, share, tip, k]) => [label, share, tip, k ? { key: k, dir: sort?.col === k ? sort.dir : undefined } : undefined] as const)) +
      scrollPart('glist', A.list, A.listBar, list) +
      scrollPart('gpane', A.pane, A.paneBar, `<div class="gpanei">${pane}</div>`) +
      `<div class="ginfo" style="${at(A.info)}"><div>${first}</div><div class="gsub">${professionFilter(g, everyone, app.ui.guildProf)}${out ? tr` (${out} masqués par le filtre)` : ''} · ${hint}</div></div>`,
    foot: footButtons(A.foot, buttons, 4),
  };
}
