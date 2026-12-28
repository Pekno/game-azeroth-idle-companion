import { pl, tr } from '../i18n/index.ts';
import { art, type Art } from '../assets/index.ts';
import { heroFace } from '../render/monsters.ts';
import { classColor } from '../content/index.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { auditBlock, auditing, charterPrice, companionBlock, inTraining, kickCost, MAX_PLACES, nextRank, renownPoints, renownRank, rosterSize, trainSlots } from '../sim/guild.ts';
import { className, raceById, raceName } from '../sim/hero.ts';
import { recommendedGs } from '../sim/levels.ts';
import { guildTiers, ranking, weeksSince } from '../sim/rivals.ts';
import { averageItemLevel } from '../sim/mate-gear.ts';
import { clamp } from '../sim/text.ts';
import { isGoodTrait, type GuildMember, type Trait } from '../sim/types.ts';
import { sortRows } from './sort.ts';
import type { GuildSort, GuildSortCol } from './types.ts';
import { columnHeads, footButtons, frameClose, frameTitle, ringImg, rowGlow, scrollPart } from './frame.ts';
import { at, cbx, ceilingWord, classMedal, coins, esc, evalBar, evalMark, FRAME_K, frameImg, gsColor, imPx, MASTERY_TIP, masteryShown, plural, type MasteryShown } from './kit.ts';
import { activeProfession, GS_TIP, guildCard, levelTip, loyaltyColor, LOYALTY, memberProfile, professionFilter, professionIds, seen, stateOf } from './profile.ts';
import { calendarList, calendarPane } from './calendar.ts';
import { thisWeek } from './raid.ts';
import { guildRecruitBody } from './recruit.ts';
import type { App } from './types.ts';

/*
 * The guild window (O): before the charter, the guild-to-be and its recruits (the guild is founded at the Town's registrar, with five of
 * them to sign); after it, the guild. It is the client's social frame on its guild page, wide: the head band (the name, the
 * counts and the renown) is the same on every tab; under it the list (the roster under its sortable column headers, the
 * recruit tab's people, the raid panel) beside the pane (the picked one's profile: ui/profile.ts; the guild's card when
 * nobody is picked; the raid's DKP standings), the info box under both, the buttons of the picked one along the foot
 * band, and the tabs under the frame.
 */

/** A tab under the frame. */
const tabButton = (app: App, t: 'roster' | 'recruit' | 'calendar' | 'rank', label: string): string =>
  `<button class="cat ftab${app.ui.guildTab === t ? ' on' : ''}" data-gtab="${t}">${label}</button>`;

const loyaltyBar = (m: GuildMember): string =>
  `<span class="bar" style="display:block"><i style="width:${clamp(m.loyalty, 0, 100)}%;background:${loyaltyColor(m)}"></i></span>`;

const NONE = tr('Ta guilde n’a encore aucun membre. Invite les bons coéquipiers croisés en zone ou en donjon.');
const NO_RECRUIT = tr('Pas encore de recrues. Invite les bons coéquipiers croisés en zone ou en donjon : ils signeront la charte de ta future guilde.');

/** The window's list: the members, the recruits of the guild-to-be before the charter. */
const roster = (g: Game): GuildMember[] => g.members;

/** The star beside the name of a member who brings a good trait (its names in the tooltip). */
const traitMark = (g: Game, m: GuildMember): string => {
  const s = seen(m);
  return s.some(isGoodTrait) ? `<span class="gtr" title="${esc(s.map((t) => g.content.traits[t]).join(', '))}">${imPx('raidStar')}</span>` : '';
};

/** Offline as the list's dot shows it: not online, not in a dungeon of their own, not training (« Masquer hors ligne » leaves these out). */
const offline = (m: GuildMember): boolean => stateOf(m).cls === ' off';

/** What the hero may read of a member's mastery: their evaluation's stage (ui/kit.ts). */
const shownOf = (m: GuildMember): MasteryShown => masteryShown(m, m.insight ?? 0);

/** The roster's columns: label, share of the 306 px, tooltip, sort key. The rows' grid (main.css `.grow`) takes the same shares. */
const COLUMNS: ReadonlyArray<readonly [label: string, share: number, tip: string | undefined, key: GuildSortCol]> = [
  // « Chasseresse », the longest class label, needs the 27 %; a longer name ends in an ellipsis, its icons kept (main.css).
  [tr('Nom'), 0.29, undefined, 'name'],
  [tr('Classe'), 0.27, undefined, 'cls'],
  [tr('Niv'), 0.07, tr('Niveau'), 'level'],
  [tr('Équip.'), 0.1, GS_TIP, 'gs'],
  [tr('Maîtr.'), 0.15, MASTERY_TIP, 'mastery'],
  [tr('Loyauté'), 0.12, LOYALTY, 'loyalty'],
];

/** The roster in the picked order (a click on a header: names and classes A to Z, the numbers best first); the roster's own when none. */
function sorted(g: Game, M: readonly GuildMember[], s: GuildSort | null): GuildMember[] {
  // By mastery: the known values, the words by band, whoever is still « ? » always last, whatever the direction (never by a hidden value).
  return sortRows(M, s, (m, col) =>
    col === 'name' ? m.name : col === 'cls' ? className(g.content, m.cls, m.gender) : col === 'level' ? m.level : col === 'gs' ? m.gs : col === 'mastery' ? shownOf(m).sort : m.loyalty,
  );
}

/** « 9 en ligne, 2 en donjon »: who is on, and how many of them are in a dungeon of their own. */
function onlineText(M: readonly GuildMember[]): string {
  const on = M.filter((m) => m.online).length;
  const busy = M.filter((m) => m.online && m.busy).length;
  return tr`${on} en ligne${busy ? tr`, ${busy} en donjon` : ''}`;
}

/** « Renommée : Connue », a bar and « 240 / 400 » (the next rank's threshold), the next rank's ceiling in the tooltip. */
export function guildRenownHead(g: Game): string {
  const pts = g.player.guild.renown;
  const whole = renownPoints(g);
  const r = renownRank(g);
  const n = nextRank(g);
  const pct = n ? Math.max(0, Math.min(100, ((pts - r.at) / (n.at - r.at)) * 100)) : 100;
  const tip = n ? tr`Renommée de la guilde : ${whole} points. « ${n.name} » à ${n.at} : elle attirera des joueurs jusqu’à « ${ceilingWord(n.mastery)} ».` : tr`Renommée de la guilde : ${whole} points, le plus haut rang.`;
  return (
    `<span class="grn" title="${esc(tip)}">${tr`Renommée :`} <b>${esc(r.name)}</b></span>` +
    `<span class="bar rbar" title="${esc(tip)}"><i style="width:${pct}%;background:#e6a23c"></i></span>` +
    `<span class="grn" title="${esc(tip)}">${n ? `${whole} / ${n.at}` : whole}</span>`
  );
}

/** « 4 tanks, 5 soigneurs, 14 DPS ». */
function rolesText(M: readonly GuildMember[]): string {
  const rc = (r: string): number => M.filter((m) => m.role === r).length;
  return `${plural(rc('tank'), 'tank')}, ${plural(rc('heal'), 'soigneur')}, ${rc('dps')} DPS`;
}

/** « Masquer hors ligne (3 masqués) »: Classic's « Show Offline Members » turned round, at the start of the info box's second line (the roster tab only: `hidden` is -1 elsewhere). */
function hideLine(app: App, hidden: number): string {
  if (hidden < 0) return '';
  const on = app.game.settings.hideOffline;
  return `<span class="dr ghide" data-act="hideOffline" title="${tr`Ne pas lister les membres hors ligne (retenu)`}">${cbx(on)}<span>${tr`Masquer hors ligne${hidden ? ` (${plural(hidden, tr('masqué'))})` : ''}`}</span></span> · `;
}

/** The info box's two lines (roster and raid tabs): the guild's standing, and a dim hint. */
function infoBox(app: App, M: readonly GuildMember[], hidden = -1, byProf = 0): string {
  const g = app.game;
  // The profession filter, beside « Masquer hors ligne » (the roster tab only): its select and how many it leaves out.
  const filter = hidden < 0 ? '' : `${professionFilter(g, M, app.ui.guildProf)}${byProf ? tr` (${byProf} masqués par le filtre)` : ''} · `;
  const p = g.player;
  if (p.guild.founded) {
    return (
      `<div title="${tr`Agrandir la guilde, acheter des places : au registre, en ville.`}">${tr`Places de groupe :`} <b>${p.guild.places}/${MAX_PLACES}</b> ${tr`· ${M.length}/${rosterSize(g)} membres · ${rolesText(M)} · Entraînement :`} <b>${inTraining(g).length}/${trainSlots(g)}</b></div>` +
      `<div class="gsub">${tr`${hideLine(app, hidden)}${filter}Les membres en ligne prennent tes places de groupe en donjon.`}</div>`
    );
  }
  const S = CONFIG.guild.charter.signatures;
  const n = g.members.length;
  return (
    `<div><b>${tr`Fonder une guilde`}</b> ${tr`: ${coins(charterPrice(g))} et ${S} signatures (`}<span style="color:${n >= S ? '#4cc75a' : '#ff9a7a'}">${Math.min(n, S)}/${S}</span>${tr`), au registre de la ville, la nuit à l’auberge.`}</div>` +
    `<div class="gsub">${tr`${hideLine(app, hidden)}${filter}${rolesText(M)}. Tes recrues t’accompagnent en zone, pas en donjon.`}</div>`
  );
}

/** What « Exclure » would cost, in the button's tooltip: « −10 de Renommée : exclusions récentes », « Sans coût : ninja vu ». */
function kickCostText(g: Game, k: { points: number; free: Trait | null }): string {
  if (k.free) return tr`Sans coût : ${g.content.traits[k.free].toLowerCase()} vu`;
  const heat = Math.ceil((g.player.guild.kickHeat ?? 0) - 1e-9);
  return tr`−${k.points} de Renommée : ${heat > 0 ? tr`${plural(heat, 'exclusion')} récente${pl(heat)}` : tr('exclure un membre')}`;
}

/* ---------- the roster tab ---------- */

function rosterBody(app: App, f: Art, M: readonly GuildMember[]): { body: string; foot: string } {
  const g = app.game;
  const p = g.player;
  const founded = p.guild.founded;
  const A = f.areas;
  const sel = M.find((m) => m.name === app.ui.guildSel) ?? null;
  const sort = app.ui.guildSort;
  // « Masquer hors ligne »: the list leaves the offline out (the picked one stays in the pane), the info box counts them.
  const prof = activeProfession(g, M, app.ui.guildProf);
  const byJob = prof ? M.filter((m) => professionIds(g, m).includes(prof)) : M;
  const hidden = g.settings.hideOffline ? byJob.filter(offline).length : 0;
  const shown = hidden ? byJob.filter((m) => !offline(m)) : byJob;
  const courtship = p.guild.courtship;
  const rows = shown.length
    ? sorted(g, shown, sort).map((m) => {
        const col = classColor(g.content, m.cls);
        const race = raceById(g.content, m.race);
        const st = stateOf(m);
        const state = `${st.text}${p.companion === m.name ? tr(' · avec toi') : ''}`;
        const ilvl = m.gear ? averageItemLevel(g.content, m.gear) : 0;
        const rec = recommendedGs(m.level);
        const trial = founded && m.trial;
        const evb = evalBar(m);
        const court = founded && courtship?.name === m.name ? courtship : null;
        const rowTip = court ? tr`${state}. Courtisé par « ${court.by} » : décision dans ${Math.max(1, Math.ceil(court.left / 60_000))} min` : trial ? tr`${state}. À l’essai : titularise-le pour qu’il compte dans la renommée de tes donjons de guilde.` : state;
        return (
          `<button class="grow${m === sel ? ' on' : ''}${st.cls}${trial ? ' trial' : ''}${court ? ' courted' : ''}" data-gsel="${esc(m.name)}" title="${esc(rowTip)}">${rowGlow()}` +
          `<span class="gn"><img class="por" src="${heroFace(g.content, m)}" alt="" title="${race ? esc(raceName(race, m.gender)) : ''}"><b style="color:${col}">${esc(m.name)}</b>${trial ? '<span class="gtri" title="' + tr('À l’essai') + '"></span>' : ''}${evalMark(m)}${traitMark(g, m)}${p.companion === m.name ? imPx('mapParty') : ''}</span>` +
          `<span class="gc">${classMedal(g.content, m.cls, m.gender, 12)}${esc(className(g.content, m.cls, m.gender))}</span>` +
          `<span class="gl" title="${esc(levelTip(g, m))}">${m.level}</span>` +
          `<span class="gl"><span style="color:${gsColor(m.gs, rec)}" title="${esc(tr`Conseillé à son niveau : ${rec}.${ilvl ? tr` Niveau d’objet moyen : ${Math.round(ilvl)}.` : ''}`)}">${m.gs}</span></span>` +
          `<span class="gl${evb ? ' gm' : ''}" title="${esc(MASTERY_TIP)}">${shownOf(m).cell}${evb}</span>` +
          (court
            ? `<span class="gy gcourt" title="${esc(tr`Loyauté ${Math.round(m.loyalty)}. Courtisé par « ${court.by} »`)}">${tr`${Math.max(1, Math.ceil(court.left / 60_000))} min`}</span></button>`
            : `<span class="gy" title="${tr`Loyauté ${Math.round(m.loyalty)}`}">${loyaltyBar(m)}</span></button>`)
        );
      }).join('')
    : `<div class="gnone">${byJob.length ? tr('Tous les membres sont hors ligne : décoche « Masquer hors ligne » pour les voir.') : M.length ? tr('Personne n’a ce métier : choisis « Tous » dans le filtre.') : founded ? NONE : NO_RECRUIT}</div>`;
  const heads = COLUMNS.map(([label, share, tip, key]) => [label, share, tip, { key, dir: sort?.col === key ? sort.dir : undefined }] as const);
  const why = sel ? '' : founded ? tr('Choisis d’abord un membre dans la liste.') : tr('Choisis d’abord une recrue dans la liste.');
  const n = esc(sel?.name ?? '');
  const slots = CONFIG.guild.audit.slots;
  const evaluating = !!sel?.audit;
  const evalLabel = evaluating ? tr('Arrêter l’évaluation') : tr`Évaluer ${auditing(g).length}/${slots}`;
  const trial = !!(founded && sel?.trial);
  const kick = sel && founded && !trial ? kickCost(g, sel) : null;
  const kickTip = !sel ? why : trial ? tr('Gratuit : tu mets fin à son essai, il n’est pas gardé en contact.') : kick ? kickCostText(g, kick) : tr('Sans coût : ta guilde n’est pas encore fondée.');
  const foot = footButtons(
    A.foot,
    [
      [sel && p.companion === sel.name ? tr('Laisser') : tr('Emmener'), sel ? `data-comp="${n}"` : '', sel ? (companionBlock(g, sel.name) ?? '') : why],
      [`<span data-eval>${evalLabel}</span>`, sel ? `data-audit="${n}"` : '', sel ? (auditBlock(g, sel.name) ?? '') : why],
      [tr('Inspecter'), sel ? `data-inspect="${n}"` : '', why],
      [trial ? tr('Rejeter') : founded ? tr('Exclure') : tr('Retirer'), sel ? `data-kick="${n}"` : '', sel ? '' : why, kickTip],
      [tr('Fermer'), 'data-close="wGuild"'],
    ],
    5,
    // « Arrêter l’évaluation » is the longest label of the strip.
    [1, 1.5, 1, 1, 0.8],
  );
  const body =
    columnHeads(A.cols, heads) +
    scrollPart('glist', A.list, A.listBar, rows) +
    scrollPart('gpane', A.pane, A.paneBar, `<div class="gpanei">${sel ? memberProfile(g, sel) : guildCard(g, M)}</div>`) +
    `<div class="ginfo" style="${at(A.info)}">${infoBox(app, M, hidden, M.length - byJob.length)}</div>`;
  return { body, foot };
}

/* ---------- the « Classement » tab ---------- */

const RANK_COLUMNS: ReadonlyArray<readonly [label: string, share: number]> = [['#', 0.1], [tr('Guilde'), 0.55], [tr('Boss'), 0.2], ['Sem.', 0.15]];

function rankBody(app: App, f: Art): { body: string; foot: string } {
  const g = app.game;
  const gd = g.player.guild;
  const A = f.areas;
  const wk = thisWeek();
  const rows = ranking(g, wk);
  const total = guildTiers(g, gd.name, wk).tiers.reduce((n, t) => n + t.of, 0);
  const sel = rows.find((r) => r.name === app.ui.rankSel) ?? rows.find((r) => r.hero) ?? rows[0];
  const list = rows
    .map(
      (r) =>
        `<button class="grow krow${r.hero ? ' hero' : ''}${r === sel ? ' on' : ''}" data-ksel="${esc(r.name)}" title="${esc(r.name)}">${rowGlow()}` +
        `<span class="gl">${r.rank}</span><span class="gn"><b>${esc(r.name)}</b></span><span class="gl">${r.bosses}/${total}</span><span class="gl">${r.week}</span></button>`,
    )
    .join('');
  const { tiers, firsts } = guildTiers(g, sel.name, wk);
  const pane =
    `<div class="ph">${esc(sel.name)}${sel.hero ? tr(' (ta guilde)') : ''}</div><div class="pdim">${tr`${sel.rank === 1 ? "1re" : sel.rank + "e"} de la faction · ${sel.bosses}/${total} boss`}</div>` +
    tiers
      .map((t) => `<div class="ktier"><span>${esc(t.raid)} ${t.down}/${t.of}</span><span class="bar"><i style="width:${t.of ? (t.down / t.of) * 100 : 0}%;background:#e6a23c"></i></span></div>`)
      .join('') +
    `<div class="ktier first">${tr`Premier sur : ${firsts.length ? firsts.map(esc).join(', ') : tr('aucun boss')}`}</div>`;
  const info =
    `<div>${tr`Semaine ${weeksSince(gd.foundedWeek, wk)} depuis la fondation de « ${esc(gd.name)} »`}</div>` +
    `<div class="gsub">${tr`Classement propre au jeu : Classic n’en avait pas.`}</div>`;
  return {
    body:
      columnHeads(A.cols, RANK_COLUMNS.map(([label, share]) => [label, share, undefined, undefined] as const)) +
      scrollPart('glist', A.list, A.listBar, list) +
      scrollPart('gpane', A.pane, A.paneBar, `<div class="gpanei">${pane}</div>`) +
      `<div class="ginfo" style="${at(A.info)}">${info}</div>`,
    foot: footButtons(A.foot, [[tr('Fermer'), 'data-close="wGuild"']], 5),
  };
}

/* ---------- the window ---------- */

export function guildFramed(app: App, f: Art): string {
  const g = app.game;
  const p = g.player;
  const founded = p.guild.founded;
  const M = roster(g);
  const A = f.areas;
  // « Classement » exists once the guild is founded: before, its tab falls back to the roster.
  const tab = app.ui.guildTab === 'rank' && !founded ? 'roster' : app.ui.guildTab;
  const icon = art('guildPortrait');
  const on = M.filter((m) => m.online).length;
  const counts = founded
    ? `<span class="gcount" title="${tr`${M.length} membres sur ${rosterSize(g)} places, ${on} en ligne`}">${M.length}/${rosterSize(g)} · ${onlineText(M)}</span>`
    : `<span class="gcount">${tr`${M.length}/${rosterSize(g)} recrues · ${onlineText(M)}`}</span>`;
  const head =
    (founded ? `<input class="inp" id="gname" value="${esc(p.guild.name)}" maxlength="24" aria-label="${tr`Nom de la guilde`}">` : `<span class="gtitle" title="${tr`La charte : ${Math.min(M.length, CONFIG.guild.charter.signatures)}/${CONFIG.guild.charter.signatures} signatures (voir en bas).`}">${tr`Guilde en projet`}</span>`) +
    counts +
    `<span class="grenown">${guildRenownHead(g)}</span>`;
  const tabs = `<div class="ftabs" style="top:${f.height * FRAME_K - 9}px">${tabButton(app, 'roster', founded ? tr('Membres') : tr('Recrues'))}${tabButton(app, 'recruit', tr('Recrutement'))}${tabButton(app, 'calendar', tr('Calendrier'))}${founded ? tabButton(app, 'rank', tr('Classement')) : ''}</div>`;

  let title: string;
  let body: string;
  let foot: string;
  if (tab === 'recruit') {
    title = tr('Recrutement');
    ({ body, foot } = guildRecruitBody(app, f));
  } else if (tab === 'rank') {
    title = tr('Classement');
    ({ body, foot } = rankBody(app, f));
  } else if (tab === 'calendar') {
    title = tr('Calendrier');
    // The panel takes the column headers' band and the list under them.
    body =
      scrollPart('glist', [A.list[0], A.cols[1], A.list[2], A.list[1] + A.list[3] - A.cols[1]], A.listBar, calendarList(app)) +
      scrollPart('gpane', A.pane, A.paneBar, `<div class="gpanei">${calendarPane(app)}</div>`) +
      `<div class="ginfo" style="${at(A.info)}">${infoBox(app, M)}</div>`;
    foot = footButtons(A.foot, [[tr('Fermer'), 'data-close="wGuild"']], 5);
  } else {
    title = tr('Guilde');
    ({ body, foot } = rosterBody(app, f, M));
  }
  return (
    ringImg(icon.url, A.portrait) +
    frameImg(f) +
    frameTitle(A.title, title) +
    frameClose('wGuild', A.close) +
    `<div class="ghead" style="${at(A.head)}">${head}</div>` +
    body +
    foot +
    tabs
  );
}
