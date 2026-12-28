import { decimal, lang, locale, percent, pl, tr } from '../i18n/index.ts';
import { im, itemIcon } from '../assets/index.ts';
import { heroFace } from '../render/monsters.ts';
import { classColor } from '../content/index.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { craftName, specName } from '../sim/crafting.ts';
import { charterPrice, contactChance, guildKind, guildLean, inTraining, nextRank, paceOf, recruitBlock, renownPoints, renownRank, renownFactor, renownRefusal, rosterSize, trainBlock, trainGain, trainMs, trainPrice, trainSlots } from '../sim/guild.ts';
import { classAndRace, className, mateLook, raceById, raceName } from '../sim/hero.ts';
import { recommendedGs } from '../sim/levels.ts';
import { masteryKnown, masteryMind, masteryOf, pvpMasteryOf, type MasteryKind } from '../sim/mastery.ts';
import { averageItemLevel, gearScoreOf, peekGear } from '../sim/mate-gear.ts';
import { craftSkillOf, guildRecipes, memberKnows, paceWord, personCrafts, personSpec } from '../sim/artisans.ts';
import { levelSkill, mateProfessions, profName, rankIndex, rankName } from '../sim/professions.ts';
import { heroRank } from '../sim/rep.ts';
import { clamp, money } from '../sim/text.ts';
import { courtBar, talkBlock } from '../sim/rivals.ts';
import type { ContactSave, FormerSave, Gender, GuildMember, Mate, Trait } from '../sim/types.ts';
import { CRAFTS, type CraftSkillId } from '../content/types.ts';
import { isBadTrait, isGoodTrait } from '../sim/types.ts';
import { contentItem } from './wishlist.ts';
import { ceilingWord, claimLine, classMedal, coins, esc, EVAL_COLOR, evalMark, imPx, gsColor, MASTERY_PVP_TIP, MASTERY_TIP, masteryShown, masteryWord, mindLine, plural, QC, RL } from './kit.ts';
import { dropdown, type DdOption } from './dropdown.ts';
import { nextRaid } from '../sim/raid.ts';
import { thisWeek } from './raid.ts';

/*
 * The guild window's profiles (the pane beside the list): a member's, a contact's or an applicant's, the guild's card when
 * nobody is picked, the renown's card of the recruit tab, and the helpers they share with the rows. Block by block, a rule
 * between them (.prule); numbers with a bar (.pbar); every fact comes from the sim, the clock's stamps through `g.clock`.
 */

export const GS_TIP = tr('Score d’équipement : il monte avec les donjons, faits ensemble ou de leur côté, et les objets gagnés au Besoin. Un membre sous l’équipement conseillé du donjon aide moins le groupe.');
export const LOYALTY = tr`La loyauté monte avec les donjons faits ensemble et avec ta réputation quand elle est bonne ; elle baisse si tu leur prends un objet dont ils avaient besoin, s’ils te voient te faire exclure d’un groupe, et avec une mauvaise réputation. Sous ${CONFIG.guild.leaveBelowLoyalty}, ils s’en vont.`;

/** The tags of a member the hero has seen, as the content names them: never an unseen one. */
export const seen = (m: Pick<GuildMember, 'traits' | 'known'>): Trait[] => m.traits.filter((t) => (m.known ?? m.traits).includes(t));

export const loyaltyColor = (m: Pick<GuildMember, 'loyalty'>): string => (m.loyalty > 50 ? '#4cc75a' : m.loyalty > 25 ? '#e6a23c' : '#e0564a');

/** Minutes left of a training, rounded up (at least 1). */
export const trainMin = (m: GuildMember): number => Math.max(1, Math.ceil((m.train?.left ?? 0) / 60000));

/** Where they are: in training (away), online, in a dungeon of their own (guild.ts), or offline, and its dot's color. */
export const stateOf = (m: GuildMember): { text: string; color: string; cls: string } =>
  m.train ? { text: tr`En entraînement : ${trainMin(m)} min`, color: '#c58bff', cls: ' train' } : m.busy ? { text: tr`En donjon : ${m.busy.what}`, color: '#4a7fe0', cls: ' busy' } : m.online ? { text: tr('En ligne'), color: '#4cc75a', cls: '' } : { text: tr('Hors ligne'), color: '#4a5068', cls: ' off' };

/** Their level against the hero's, for the level's tooltip (« 3 niveaux au-dessus de toi »). */
export function levelTip(g: Game, m: { level: number }): string {
  const d = m.level - g.player.level;
  return d === 0 ? tr('Ton niveau') : tr`${plural(Math.abs(d), tr('niveau'))} ${d > 0 ? tr('au-dessus') : tr('en dessous')} de toi`;
}

/** How much they play, from their pace (« joue beaucoup »): they are online more, and climb faster on their own. */
export const assiduity = (m: GuildMember): string => {
  const p = paceOf(m);
  return p > 1.13 ? tr('joue beaucoup') : p < 0.87 ? tr('joue peu') : tr('joue régulièrement');
};

/** The loyalty's drift at the hero's rank (CONFIG.rep.ranks[].loyalty): « Ta réputation (Douteux) : −3 de loyauté par heure. » */
export function driftLine(g: Game): string {
  const r = heroRank(g);
  if (!r.loyalty) return tr`Ta réputation (${r.name}) : leur loyauté ne bouge pas avec le temps.`;
  return tr`Ta réputation (${r.name}) : ${r.loyalty > 0 ? '+' : '−'}${Math.abs(r.loyalty)} de loyauté par heure.`;
}

/** The same, short: « −3/h », « stable ». */
export function driftShort(g: Game): string {
  const v = heroRank(g).loyalty;
  return v ? `${v > 0 ? '+' : '−'}${Math.abs(v)}/h` : 'stable';
}

const comma = (n: number): string => String(n).replace('.', decimal());

/* ---------- the small pieces ---------- */

/** A bar of the pane (6 px), `pct` full in `color`. */
const pbar = (pct: number, color: string): string => `<span class="gbar"><i style="width:${clamp(pct, 0, 100)}%;background:${color}"></i></span>`;

/** A label, its value and a bar: « Équipement 698 ▓▓▓ ». */
export const stat = (label: string, value: string | number, pct: number, color: string, tip = '', after = ''): string =>
  `<div class="pstat"${tip ? ` title="${esc(tip)}"` : ''}><span class="plab">${label}</span><b style="color:${color}">${value}</b>${pbar(pct, color)}${after ? `<span class="pafter">${after}</span>` : ''}</div>`;

export const dim = (html: string, tip = ''): string => `<div class="pdim"${tip ? ` title="${esc(tip)}"` : ''}>${html}</div>`;
export const block = (title: string, html: string): string => `<div class="prule"></div><div class="pblock">${title ? `<div class="ph">${title}</div>` : ''}${html}</div>`;

/** The tag's colour by tone: good gold, bad red, mixed white. */
const toneColor = (t: Trait): string => (isGoodTrait(t) ? '#ffd36b' : isBadTrait(t) ? '#ff9a7a' : '#fff');

/** One line a tag seen, « • noob — joue moins bien (−20 de maîtrise) », in its tone's colour; the rest to discover in grey. */
export function tagList(g: Game, traits: readonly Trait[], known: readonly Trait[], none: string): string {
  const shown = traits.filter((t) => known.includes(t));
  const lines = shown.map((t) => `<div class="ptag">• <b style="color:${toneColor(t)}">${esc(g.content.traits[t])}</b><span class="pdim"> — ${esc(g.content.tagLines[t])}</span></div>`);
  const hidden = traits.length - shown.length;
  if (hidden > 0) lines.push(`<div class="pgrey">${tr`${hidden} étiquette${pl(hidden)} à découvrir`}</div>`);
  return lines.length ? lines.join('') : `<div class="pgrey">${none}</div>`;
}

/** The face, the name (with the ★ when a seen tag is good), the gendered class and race, the level and the role. */
export function identity(g: Game, o: { name: string; cls: ContactSave['cls']; race: string; gender: Gender; level: number; role: ContactSave['role']; star: string }): string {
  const race = raceById(g.content, o.race);
  const col = classColor(g.content, o.cls);
  return (
    `<div class="pid"><img class="por" src="${heroFace(g.content, o)}" alt="" style="width:24px;height:24px">` +
    `<div class="pidt"><div class="pname"><b style="color:${col}">${esc(o.name)}</b>${o.star}</div>` +
    `<div class="pdim">${classMedal(g.content, o.cls, o.gender, 11)} ${race ? classAndRace(esc(className(g.content, o.cls, o.gender)), esc(raceName(race, o.gender))) : esc(className(g.content, o.cls, o.gender))}</div>` +
    `<div><span title="${esc(levelTip(g, o))}">${tr`Niveau ${o.level}`}</span> · ${im(RL[o.role].ic, 11)} ${o.role === 'heal' ? tr('Soigneur') : RL[o.role].n}</div></div></div>`
  );
}

export const star = (g: Game, known: readonly Trait[], traits: readonly Trait[]): string => {
  const good = traits.filter((t) => known.includes(t) && isGoodTrait(t));
  return good.length ? `<span class="gtr" title="${esc(good.map((t) => g.content.traits[t]).join(', '))}">${imPx('raidStar')}</span>` : '';
};


/* ---------- the professions ---------- */

/** What a person's professions are read from: their name, their level and, for a member, the crafts saved. */
type Crafter = { name: string; level: number; crafts?: Partial<Record<CraftSkillId, number>>; pace?: number };

/** One profession of a person: its id (a gathering profession's or a craft's), « Alchimie », the skill, and for a craft the rank's word and the specialization held. */
export interface ProfLine {
  id: string;
  name: string;
  skill: number;
  rank?: string;
  spec?: string;
}

/** A person's professions, the gatherers first (their level's skill) then the crafts (the saved skill, else the level's): from their name, so a contact has them too. */
export function professionLines(g: Game, p: Crafter): ProfLine[] {
  const gather = mateProfessions(p.name).map((id): ProfLine => ({ id, name: profName(g.content, id), skill: levelSkill(p.level) }));
  const crafts = personCrafts(p.name).map((id): ProfLine => {
    const skill = craftSkillOf(p, id);
    const sp = personSpec(g.content, p, id);
    return { id, name: craftName(id), skill, rank: rankName(g.content, rankIndex(skill)), ...(sp !== null ? { spec: specName(g.content, id, sp) } : {}) };
  });
  return [...gather, ...crafts];
}

/** « Alchimie 225, Minage 180 »: the short line of a stranger's pane and a recruit's row; '' for nobody with a profession. */
export const professionsShort = (g: Game, p: Crafter): string => professionLines(g, p).map((l) => `${l.name} ${l.skill}`).join(', ');

const PACE_LINE = { vite: tr('Progresse vite'), normalement: tr('Progresse normalement'), lentement: tr('Progresse lentement') } as const;

/** The « Métiers » block: a line a profession (« Alchimie 225 · Expert », « Minage 180 »), the pace line of whoever has one, « Aucun métier » for nobody. */
export function professionsBlock(g: Game, p: Crafter): string {
  const lines = professionLines(g, p).map((l) => `<div class="pprof">${esc(l.name)} ${l.skill}${l.rank && l.spec !== undefined ? ` · ${esc(l.rank)} · ${esc(l.spec)}` : l.rank ? ` · ${esc(l.rank)}` : ''}</div>`);
  const w = paceWord(p);
  return block(tr('Métiers'), (lines.length ? lines.join('') : '<div class="pgrey">' + tr('Aucun métier') + '</div>') + (w ? dim(PACE_LINE[w]) : ''));
}

/** The ids of a person's professions, for the guild window's filter. */
export const professionIds = (g: Game, p: Crafter): string[] => professionLines(g, p).map((l) => l.id);

/** The filter's `#gprof` dropdown, listing only the professions someone of `people` has (the picked one stays listed while someone has it). */
export function professionFilter(g: Game, people: readonly Crafter[], picked: string | null): string {
  const names = new Map<string, string>();
  for (const p of people) for (const l of professionLines(g, p)) names.set(l.id, l.name);
  const opts: DdOption[] = [{ value: '', label: tr('Tous') }, ...[...names].sort((a, b) => a[1].localeCompare(b[1], 'fr')).map(([id, n]) => ({ value: id, label: n }))];
  return `<label class="gprofl">${tr`Métier : ${dropdown({ id: 'gprof', options: opts, value: picked ?? '', ariaLabel: tr('Métier') })}`}</label>`;
}

/** The filter's pick as the list uses it: null when no one of `people` has it any more (the dropdown then shows « Tous »). */
export function activeProfession(g: Game, people: readonly Crafter[], picked: string | null): string | null {
  return picked && people.some((p) => professionIds(g, p).includes(picked)) ? picked : null;
}

/* ---------- a member ---------- */

/** The « Note » row of a member's or a former member's pane: one line of the hero's own words (≤ CONFIG.guild.noteMax), saved on Enter and on blur (ui/windows.ts `.gnote`). */
export const noteBlock = (name: string, note: string | undefined): string =>
  block('', `<div class="pstat"><span class="plab">${tr`Note`}</span><input class="inp gnote" data-note="${esc(name)}" value="${esc(note ?? '')}" maxlength="${CONFIG.guild.noteMax}" placeholder="${tr`Une note sur ce membre…`}" aria-label="${tr`Note sur ${esc(name)}`}"></div>`);

/** « depuis 2 h »: the time since a stamp, from `ago` (« il y a 2 h »); '' while unknown. */
function sinceText(g: Game, at: number): string {
  const a = ago(g, at);
  if (lang() !== 'fr') return a;
  return a.startsWith('il y a ') ? `depuis ${a.slice(7)}` : a;
}

/** « À l’essai · depuis 2 h »: what the trial is and what the full membership changes. */
export function trialText(g: Game, m: GuildMember): string {
  const since = sinceText(g, m.since ?? 0);
  return (
    `<div class="ph">${tr`À l’essai${since ? ` · ${since}` : ''}`}</div>` +
    `<div class="pdim">${m.gender === 'f' ? tr('Titularise-la pour qu’elle compte dans la renommée de guilde ; la rejeter ne coûte rien.') : tr('Titularise-le pour qu’il compte dans la renommée de guilde ; le rejeter ne coûte rien.')}</div>`
  );
}

const trialButton = (m: GuildMember): string => `<div class="pbtn"><button class="qpb inl" data-titularise="${esc(m.name)}">${tr`Titulariser`}</button></div>`;

/** « Offre de « G » »: the rival guild's offer, the minutes left and the bar under which they go; '' for a member no one courts. */
export function courtText(g: Game, m: GuildMember): string {
  const c = g.player.guild.courtship;
  if (!c || c.name !== m.name) return '';
  const P = CONFIG.rivals.poach;
  const bar = courtBar(m);
  const min = Math.max(1, Math.ceil(c.left / 60_000));
  const late = !c.talked && !m.traits.includes('loyal') && m.loyalty < bar && m.loyalty + P.talkLoyalty < bar;
  return (
    `<div class="ph">${tr`Offre de « ${esc(c.by)} »`}</div>` +
    `<div class="pdim">${tr`Décision dans ${min} min. Sous ${bar} de loyauté, ${m.gender === 'f' ? tr('elle') : tr('il')} part.`}</div>` +
    (late ? `<div class="pbad">${tr`Trop tard : même avec +${P.talkLoyalty}, ${m.gender === 'f' ? tr('elle') : tr('il')} reste sous ${bar}.`}</div>` : '')
  );
}

/** « Lui parler » under the offer, with why it can't be done. */
function talkButton(g: Game): string {
  const P = CONFIG.rivals.poach;
  const why = talkBlock(g);
  return (
    `<div class="pbtn"><button class="qpb inl" data-talk="1"${why ? ' disabled' : ''}>${tr`Lui parler (+${P.talkLoyalty} loyauté, ${money(P.talkCost)})`}</button></div>` +
    (why ? `<div class="pbad">${esc(why)}</div>` : '')
  );
}

/** Where an evaluation stands, the word after its bar and under the pane's mastery: once known it stays; else it goes on while `running`. */
export const evalWord = (known: boolean, running: boolean): string => (known ? tr('connue') : running ? tr('en cours') : tr('à l’arrêt'));

/** One Maîtrise's row by the evaluation's stage: the number and its bar only once known. */
function masteryRow(label: string, tip: string, ms: ReturnType<typeof masteryShown>): string {
  return ms.value !== null
    ? stat(label, Math.round(ms.value), ms.value, '#8fb4ff', tip, esc(masteryWord(ms.value)))
    : `<div class="pstat" title="${esc(tip)}"><span class="plab">${label}</span><b class="pword">${esc(ms.text)}</b></div>`;
}

/**
 * The two Maîtrise rows by the evaluation's stages (the number and its bar only once known), the claim while the JcE one is under
 * the word's threshold, each one's « Évaluation » bar, and the rates of what moves them. The JcE evaluation needs a slot (`audit`);
 * the JcJ one goes on by itself once the slot runs or the JcE one is known, from the road's PvP fights.
 */
export function masteryRows(g: Game, m: GuildMember, ms: ReturnType<typeof masteryShown>): string {
  const A = CONFIG.guild.audit;
  const insight = Math.floor(m.insight ?? 0);
  const insightPvp = Math.floor(m.insightPvp ?? 0);
  const claim = ms.stage === 'unknown' ? dim(esc(claimLine(g, m))) : '';
  const known = masteryKnown(m);
  const knownPvp = masteryKnown(m, 'pvp');
  const evalTip = tr('L’évaluation : tu apprends la maîtrise de quelqu’un en jouant avec lui, sur la route, en donjon et en raid.');
  const evalTipPvp = tr('L’évaluation JcJ : tu apprends sa maîtrise JcJ en combattant des joueurs avec lui sur la route.');
  const evalRow = stat(tr('Évaluation'), `${insight}${percent()}`, insight, known ? '#4cc75a' : EVAL_COLOR, evalTip, evalWord(known, !!m.audit));
  const runsPvp = !!m.audit || known;
  const evalPvp = stat(tr('Évaluation'), `${insightPvp}${percent()}`, insightPvp, knownPvp ? '#4cc75a' : EVAL_COLOR, evalTipPvp, evalWord(knownPvp, runsPvp));
  const rates = m.audit
    ? dim(tr`route ${comma(A.roadPerMin)} %/min · boss +${A.dungeonBoss} % · raid +${A.raidBoss} % · combat JcJ +${A.pvpFight} %`)
    : runsPvp && !knownPvp ? dim(tr`combat JcJ +${A.pvpFight} %`) : '';
  return (
    masteryRow(tr('Maîtrise JcE'), MASTERY_TIP, ms) + claim + evalRow +
    masteryRow(tr('Maîtrise JcJ'), MASTERY_PVP_TIP, masteryShown(m, m.insightPvp ?? 0, 'pvp')) + evalPvp + rates
  );
}

/** The « Étiquettes » block's first line: the member's mind (JcE, JcJ or hybride) once both evaluations reached the word, « Profil à découvrir » before. */
export function mindBlock(m: GuildMember): string {
  const W = CONFIG.guild.audit.word;
  if ((m.insight ?? 0) < W || (m.insightPvp ?? 0) < W) return '<div class="pgrey">' + tr('Profil à découvrir') + '</div>';
  const mind = masteryMind(m.mastery ?? masteryOf(m.name, m.traits), m.pvpMastery ?? pvpMasteryOf(m.name));
  return `<div class="ptag">• <b>${tr`Profil`}</b><span class="pdim"> — ${esc(mindLine(mind))}</span></div>`;
}

/** One training line: its price, time and gain, or the refusal in red (prefixed by its kind); `tail` (the pane's button) ends the line when it can go. */
export function trainText(g: Game, m: GuildMember, kind: MasteryKind, tail = ''): string {
  const label = kind === 'pvp' ? tr('JcJ') : tr('JcE');
  const why = trainBlock(g, m.name, kind);
  if (why) return tr`<div class="pbad">${label} : ${esc(why)}</div>`;
  // From the range on the price and the gain are read off the range's middle: « environ ».
  const about = masteryKnown(m, kind) ? '' : tr('environ ');
  return `<div>${tr`${label} : ${about}${coins(trainPrice(g, m, kind))} · ${Math.round(trainMs(m) / 60000)} min · ${about}+${comma(trainGain(m, kind))}${tail}`}</div>`;
}

const trainButton = (m: GuildMember, kind: MasteryKind): string => ` <button class="qpb inl" data-train="${esc(m.name)}" data-kind="${kind}">${tr`Entraîner`}</button>`;

/** The training under way, else a line a kind, each written by `line`. */
export function trainingRows(m: GuildMember, line: (kind: MasteryKind) => string): string {
  if (m.train) return `<div>${tr`En entraînement : ${trainMin(m)} min · +${comma(m.train.gain)} de maîtrise ${m.train.kind === 'pvp' ? tr('JcJ') : tr('JcE')}`}</div>`;
  return line('pve') + line('pvp');
}

/** « Commander… » under a member's « Métiers »: opens the trade window on the Guild tab, on the first craft of theirs with a recipe to order. */
function orderButton(g: Game, m: GuildMember): string {
  const craft = CRAFTS.find((c) => craftSkillOf(m, c) > 0 && guildRecipes(g, c).some((r) => memberKnows(g, m, r)));
  return craft ? `<div class="pblock"><button class="gorder" data-act="orderOpen" data-craft="${craft}" data-member="${esc(m.name)}">${tr`Commander…`}</button></div>` : '';
}

/** A member's gear score against the one advised at their level, with their average item level once they have gear. */
export function memberGearRows(g: Game, m: GuildMember): string {
  const rec = recommendedGs(m.level);
  const ilvl = m.gear ? averageItemLevel(g.content, m.gear) : 0;
  return stat(tr('Équipement'), m.gs, (m.gs / rec) * 100, gsColor(m.gs, rec), GS_TIP) + dim(tr`conseillé ${rec}${ilvl ? tr` · niv. d’objet ${Math.round(ilvl)}` : ''}`);
}

/** What a member did with the hero: the counts, then the items they won and the last three of them. */
export function doneWithYou(g: Game, m: GuildMember): string {
  const items = (m.got ?? [])
    .slice(-3)
    .map((id) => contentItem(g, id))
    .filter((it): it is NonNullable<typeof it> => !!it)
    .map((it) => `<img class="pitem" src="${itemIcon(it)}" alt="" data-tip="1" data-pid="${esc(it.id ?? "")}" style="border-color:${QC[it.quality]}">`)
    .join('');
  const nGot = m.got?.length ?? 0;
  return (
    `<div>${tr`${plural(m.runs ?? 0, tr('donjon'))} · ${plural(m.raids ?? 0, 'raid')} · ${m.bosses ?? 0} boss`}</div>` +
    `<div class="pgot">${tr`${nGot} objet${pl(nGot)} gagné${pl(nGot)}${items}`}</div>`
  );
}

/** « Profil complet » under a pane: the whole profile, on Inspect's « Profil » tab (ui/profile-tab.ts). */
const profileButton = (name: string): string =>
  block('', `<div class="pbtn"><button class="qpb inl" data-inspect="${esc(name)}" data-inspect-tab="profile">${tr`Profil complet`}</button></div>`);

/**
 * The picked member's pane (a recruit's before the charter): what its buttons depend on (the state, the note, the trial, a rival's
 * offer, the loyalty, the JcE mastery and its evaluation, the trainings, the order), then « Profil complet » for the rest.
 */
export function memberProfile(g: Game, m: GuildMember): string {
  const founded = g.player.guild.founded;
  const st = stateOf(m);
  const known = m.known ?? m.traits;
  const ms = masteryShown(m, m.insight ?? 0);
  const train = m.train ? Math.round(100 * (1 - m.train.left / Math.max(1, trainMs(m)))) : 0;
  const leave = tr`Sous ${CONFIG.guild.leaveBelowLoyalty}, ils s’en vont.`;

  const state =
    `<div title="${esc(st.text)}"><span class="pdot" style="background:${st.color}"></span> ${esc(st.text)}${g.player.companion === m.name ? tr(' · avec toi') : ''} · <span class="pdim">${esc(assiduity(m))}</span></div>` +
    (m.train ? pbar(train, '#c58bff') : '');

  const numbers =
    stat(tr('Loyauté'), Math.round(m.loyalty), m.loyalty, loyaltyColor(m), `${driftLine(g)} ${leave}`, esc(driftShort(g))) +
    dim(leave) +
    `<div class="pstat" title="${esc(MASTERY_TIP)}"><span class="plab">${tr`Maîtrise JcE`}</span><b class="pword">${esc(ms.text)}</b></div>` +
    dim(tr`Évaluation : ${evalWord(masteryKnown(m), !!m.audit)}`);

  const training = founded ? trainingRows(m, (kind) => trainText(g, m, kind, trainButton(m, kind))) : '';

  return (
    `<div class="pblock">${identity(g, { name: m.name, cls: m.cls, race: m.race, gender: m.gender, level: m.level, role: m.role, star: evalMark(m) + star(g, known, m.traits) })}</div>` +
    block('', state) +
    noteBlock(m.name, m.note) +
    (founded && m.trial ? block('', trialText(g, m) + trialButton(m)) : '') +
    (founded && g.player.guild.courtship?.name === m.name ? block('', courtText(g, m) + talkButton(g)) : '') +
    block('', numbers) +
    (founded ? block(tr('Entraînement'), training) : '') +
    orderButton(g, m) +
    profileButton(m.name)
  );
}

/* ---------- the guild ---------- */

/** What the renown moves with, from CONFIG.guild.renown, at the guild's lean. */
function renownMoves(g: Game): string {
  const R = CONFIG.guild.renown;
  const sg = (n: number): string => `${n > 0 ? '+' : '−'}${Math.abs(n)}`;
  const rate = (n: number, kind: 'pve' | 'pvp'): string => `+${(n * renownFactor(g, kind)).toLocaleString(locale(), { maximumFractionDigits: 2 })}`;
  return [
    tr`${rate(R.dungeonPer, 'pve')} par guildé présent dans un donjon (${R.dungeonSeats} au moins)`,
    tr`${rate(R.raidBossPer, 'pve')} par guildé par boss de raid`,
    tr`${rate(R.raidClearPer, 'pve')} par guildé par raid terminé`,
    tr`${rate(R.bgWinPer, 'pvp')} par guildé présent dans une bataille gagnée (${R.bgSeats + 1} au moins)`,
    tr`${sg(R.gaveUp)} donjon ou bataille abandonnés`,
    tr`${sg(R.raidLost)} nuit de raid perdue`,
    tr`${sg(R.memberLeft)} départ en colère`,
  ].map((s) => `<div class="pmove">${s}</div>`).join('');
}

/** The two-colour bar of the guild's lean: JcE amber on the left, JcJ red on the right. */
const leanBar = (pctPvp: number): string =>
  `<span class="plean"><i class="pe" style="width:${100 - pctPvp}%"></i><i class="pj" style="width:${pctPvp}%"></i></span>`;

/** The guild's orientation, in words, a bar and what it earns: nothing is tooltip-only. */
function orientation(g: Game): string {
  const s = guildLean(g);
  const pj = Math.round(s * 100);
  const word = { pve: tr('JcE'), hybrid: tr('hybride'), pvp: tr('JcJ') }[guildKind(s)];
  const pc = (f: number): string => `${Math.round(f * 100)}${percent().replace(' ', '\u00a0')}`;
  return (
    `<div class="pblock"><div>${tr`Orientation :`} <b>${word}</b></div>` +
    `<div class="plr"><span style="color:#e6a23c">${tr`JcE ${100 - pj}\u00a0%`}</span>${leanBar(pj)}<span style="color:#d0473c">${tr`${pj}\u00a0% JcJ`}</span></div>` +
    dim(g.player.guild.founded ? tr('Selon tes membres titulaires et toi.') : tr('Selon tes recrues et toi.')) +
    dim(tr`Raids et donjons ${pc(renownFactor(g, 'pve'))} · champs de bataille ${pc(renownFactor(g, 'pvp'))}`) +
    '</div>'
  );
}

/** The renown's head: the rank, the bar, what the next rank admits and the guild's orientation. */
export function renownHead(g: Game): string {
  const pts = g.player.guild.renown;
  const r = renownRank(g);
  const n = nextRank(g);
  const pct = n ? ((pts - r.at) / (n.at - r.at)) * 100 : 100;
  return (
    `<div class="pblock"><div>${tr`Renommée :`} <b style="color:#ffd100">${esc(r.name)}</b> ${n ? `${renownPoints(g)} / ${n.at}` : renownPoints(g)}</div>${pbar(pct, '#e6a23c')}` +
    dim(n ? tr`${esc(n.name)} à ${n.at} : attire des joueurs jusqu’à « ${ceilingWord(n.mastery)} » (JcE ou JcJ)` : tr('Rang le plus haut.')) + '</div>' +
    orientation(g)
  );
}

/** How the renown moves. */
export const renownBlock = (g: Game): string => block(tr('Comment elle bouge'), renownMoves(g));

/** The renown's card: its head and how it moves. */
export function renownCard(g: Game): string {
  return renownHead(g) + renownBlock(g);
}

/** The guild's card, when nobody is picked: the name and renown, the roster in figures, the next raid; before the charter, the recruits'. */
export function guildCard(g: Game, M: readonly GuildMember[]): string {
  const gd = g.player.guild;
  const rc = (r: string): number => M.filter((m) => m.role === r).length;
  const roles = tr`${plural(rc('tank'), 'tank')} · ${plural(rc('heal'), tr('soigneur'))} · ${rc('dps')} DPS`;
  if (!gd.founded) {
    const S = CONFIG.guild.charter.signatures;
    const n = g.members.length;
    return (
      `<div class="pblock"><b style="color:#ffd100">${tr`Guilde en projet`}</b></div>` +
      renownCard(g) +
      block(tr('Tes recrues'), `<div>${tr`Fonder : ${coins(charterPrice(g))} et ${S} signatures (`}<span style="color:${n >= S ? '#4cc75a' : '#ff9a7a'}">${Math.min(n, S)}/${S}</span>${tr`), au registre de la ville, la nuit à l’auberge.`}</div>${dim(roles)}${dim(tr('Tes recrues t’accompagnent en zone, pas en donjon.'))}`) +
      `<div class="prule"></div><div class="pgrey">${tr`Choisis une recrue pour la voir en détail.`}</div>`
    );
  }
  const on = M.filter((m) => m.online).length;
  // Only the members whose mastery the hero knows: an average of the rest would betray it.
  const evaluated = M.filter((m) => masteryKnown(m));
  const avgM = evaluated.length ? Math.round(evaluated.reduce((s, m) => s + (m.mastery ?? masteryOf(m.name, m.traits)), 0) / evaluated.length) : 0;
  const avgG = M.length ? Math.round(M.reduce((s, m) => s + m.gs, 0) / M.length) : 0;
  const raid = nextRaid(g, thisWeek());
  return (
    `<div class="pblock"><b style="color:#ffd100">${esc(gd.name)}</b></div>` +
    renownHead(g) +
    block(
      tr('Ta guilde'),
      `<div>${tr`${M.length}/${rosterSize(g)} membres · ${on} en ligne`}</div><div>${roles}</div>` +
        `<div>${tr`${evaluated.length ? tr`Maîtrise moyenne ${avgM} (${plural(evaluated.length, tr('évalué'))}) · ` : ''}${evaluated.length ? 'é' : 'É'}quipement moyen ${avgG}`}</div><div>${tr`En entraînement : ${inTraining(g).length}/${trainSlots(g)}`}</div>` +
        (raid ? `<div>${tr`Prochain raid :`} <a data-gtab="calendar">${esc(raid.name)}</a></div>` : ''),
    ) +
    renownBlock(g) +
    `<div class="prule"></div><div class="pgrey">${tr`Choisis un membre pour le voir en détail.`}</div>`
  );
}

/* ---------- a contact or an applicant ---------- */

/** A person of the recruit tab: their save, and whether they applied. */
export interface Entry {
  c: ContactSave;
  applicant: boolean;
  /** A former member (`c` is a FormerSave): the list's third section, the pane's « Ancien membre » line and note. */
  former?: boolean;
}

/** A contact as a Mate to read their gear from (the look from the name, as the sim joins them). */
export function contactMate(g: Game, c: ContactSave): Mate {
  return {
    name: c.name, cls: c.cls, ...mateLook(g.content, g.player.race, c.name, c.cls), role: c.role, traits: [...c.traits], known: [...c.known],
    hp: 100, mana: 100, mastery: masteryOf(c.name, c.traits), level: c.level,
  };
}

/** Their gear score, memoized by what it depends on (the gear is generated, so a row costs once). */
const scores = new Map<string, number>();
export function gsOf(g: Game, c: ContactSave): number {
  const key = `${c.name}|${c.cls}|${c.role}|${c.level}|${c.traits.join(',')}`;
  const hit = scores.get(key);
  if (hit !== undefined) return hit;
  const m = contactMate(g, c);
  const gs = gearScoreOf(g.content, { name: c.name, cls: c.cls, role: c.role, level: c.level, mastery: m.mastery, traits: c.traits }, peekGear(g, m));
  if (scores.size > 400) scores.clear();
  scores.set(key, gs);
  return gs;
}

/** Why they would decline now (null: they would not, or an applicant), in the words of the pane's verdict: the renown first, then the roster's size. */
export function declineReason(g: Game, e: Entry): string | null {
  const c = e.c;
  // In words only: a rank's name or a point count would give away how well they play.
  if (renownRefusal(g, c)) return tr('Vise une guilde plus renommée.');
  const full = recruitBlock(g);
  if (full) return full;
  if (!e.applicant && c.why === 'declined') return tr('A décliné la dernière fois.');
  return null;
}

/** « il y a 2 h »: the time since a stamp, by the clock the UI sends; '' while either is unknown. */
export function ago(g: Game, at: number): string {
  if (!at || !g.clock) return '';
  const min = Math.floor((g.clock - at) / 60000);
  if (min < 1) return tr('à l’instant');
  if (min < 60) return tr`il y a ${min} min`;
  if (min < 48 * 60) return tr`il y a ${Math.round(min / 60)} h`;
  return tr`il y a ${Math.floor(min / 1440)} j`;
}

/** Where and when you met: « Croisé en donjon : The Deadmines, il y a 2 h · 3 fois ». */
export function metLine(g: Game, c: ContactSave): string {
  const met = c.met;
  const parts: string[] = [];
  if (met) {
    const how = met.how === 'dungeon' ? tr('en donjon') : met.how === 'raid' ? tr('en raid') : tr('sur la route');
    const when = ago(g, met.at);
    parts.push(tr`Croisé ${how} : ${esc(met.where)}${when ? `, ${when}` : ''}`);
  }
  if ((c.times ?? 0) > 1) parts.push(tr`${c.times} fois`);
  return parts.join(' · ');
}

/** « Candidat : dit oui. », « Peut-être : 51 % de chances. » or the refusal in red. */
export const verdictLine = (g: Game, e: Entry, refusal: string | null): string =>
  refusal ? `<div class="pbad">✗ ${esc(refusal)}</div>` : `<div style="color:#4cc75a">${e.applicant ? tr('Candidat : dit oui.') : tr`Peut-être : ${Math.round(contactChance(g, e.c) * 100)} % de chances.`}</div>`;

/** The two Maîtrise rows of someone outside the guild, as far as the evaluation they had goes (none for a contact or a stranger: « ? » and what they say of themselves). */
export function outsideMasteryRows(g: Game, p: { name: string; traits: Trait[]; gender: Gender; insight?: number; insightPvp?: number }): string {
  const ms = masteryShown(p, p.insight ?? 0);
  const claim = ms.stage === 'unknown' ? dim(esc(claimLine(g, { name: p.name, traits: p.traits, gender: p.gender }))) : '';
  return masteryRow(tr('Maîtrise JcE'), MASTERY_TIP, ms) + claim + masteryRow(tr('Maîtrise JcJ'), MASTERY_PVP_TIP, masteryShown(p, p.insightPvp ?? 0, 'pvp'));
}

/** A contact's gear score against the one advised at their level (as seen). */
export function seenGearRows(g: Game, c: ContactSave): string {
  const gs = gsOf(g, c);
  const rec = recommendedGs(c.level);
  return stat(tr('Équipement'), gs, (gs / rec) * 100, gsColor(gs, rec), GS_TIP) + dim(tr`conseillé ${rec} (vu)`);
}

/** The picked contact's (or applicant's) pane: who they are, where you met and the verdict; the rest is behind « Profil complet ». */
export function contactProfile(g: Game, e: Entry): string {
  const c = e.c;
  const look = mateLook(g.content, g.player.race, c.name, c.cls);
  const refusal = declineReason(g, e);
  const met = metLine(g, c);

  const where = (e.applicant ? '<div>' + tr('Candidat : cherche une guilde') + '</div>' : '') + (met ? `<div>${met}</div>` : '') + (!e.applicant && !met ? '<div class="pgrey">' + tr('Contact') + '</div>' : '');

  return (
    `<div class="pblock">${identity(g, { name: c.name, cls: c.cls, race: look.race, gender: look.gender, level: c.level, role: c.role, star: star(g, c.known, c.traits) })}</div>` +
    block('', where) +
    block(tr('Verdict'), verdictLine(g, e, refusal)) +
    profileButton(c.name)
  );
}

/* ---------- a former member ---------- */

/** « Ancien membre : rejeté à l’essai il y a 2 h ». */
export function formerLine(g: Game, c: FormerSave): string {
  const when = ago(g, c.left);
  return tr`Ancien membre : ${c.was === 'trial' ? tr('rejeté à l’essai') : tr('retiré avant la charte')}${when ? ` ${when}` : ''}`;
}

/** A former member's pane: who they were and when they left, the hero's note and the verdict; the rest is behind « Profil complet ». */
export function formerProfile(g: Game, c: FormerSave): string {
  const look = mateLook(g.content, g.player.race, c.name, c.cls);
  const e: Entry = { c, applicant: false, former: true };
  return (
    `<div class="pblock">${identity(g, { name: c.name, cls: c.cls, race: look.race, gender: look.gender, level: c.level, role: c.role, star: star(g, c.known, c.traits) })}</div>` +
    block('', `<div>${esc(formerLine(g, c))}</div>`) +
    noteBlock(c.name, c.note) +
    block(tr('Verdict'), verdictLine(g, e, declineReason(g, e))) +
    profileButton(c.name)
  );
}
