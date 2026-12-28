import { pl, tr } from '../i18n/index.ts';
import { frameMates } from '../sim/auras.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { contactChance, recruitBlock, renownRefusal } from '../sim/guild.ts';
import { mateLook } from '../sim/hero.ts';
import { recommendedGs } from '../sim/levels.ts';
import { masteryOf } from '../sim/mastery.ts';
import { gearScoreOf, peekGear } from '../sim/mate-gear.ts';
import { raidGroups } from '../sim/raid.ts';
import type { ContactSave, FormerSave, GuildMember, Mate } from '../sim/types.ts';
import { dateText } from './achievements.ts';
import { esc, evalMark, gsColor, masteryShown } from './kit.ts';
import {
  assiduity, block, courtText, declineReason, dim, doneWithYou, driftLine, driftShort, formerLine, GS_TIP, identity, loyaltyColor, masteryRows, memberGearRows, metLine, mindBlock,
  outsideMasteryRows, professionsBlock, seenGearRows, star, stat, stateOf, tagList, trainingRows, trainText, trialText, verdictLine, type Entry,
} from './profile.ts';

/*
 * A person's whole profile, for Inspect's « Profil » tab: who they are (profileHead) and the blocks under it (profileBody), for a
 * member, a contact or an applicant, a former member, or someone of the group who is not of the guild. It builds strings only, with
 * no DOM access, and is read-only: no button, no field, no action. The guild's pane (ui/profile.ts) keeps what its buttons act on.
 */

/** Who is shown, by what the hero knows them as. */
export type ProfileSubject =
  | { kind: 'member'; m: GuildMember }
  | { kind: 'contact'; e: Entry }
  | { kind: 'former'; c: FormerSave }
  | { kind: 'stranger'; m: Mate };

/** The people of the hero's group, as their frames show them: the dungeon's or the raid's seats, else the zone's group. */
export const groupOf = (g: Game): readonly Mate[] => (g.mode === 'dungeon' && g.run ? raidGroups(g.run).flat() : frameMates(g));

/** Someone by name, in Inspect's order (ui/inspect.ts): the group (not the hero, a pet or who has left), the members, then the recruit tab's people. */
export function profileSubject(g: Game, name: string): ProfileSubject | null {
  const mate = groupOf(g).find((x) => x.name === name && !x.me && !x.pet && !x.gone);
  if (mate) {
    const saved = mate.guild || mate.comp ? g.member(name) : undefined;
    return saved ? { kind: 'member', m: saved } : { kind: 'stranger', m: mate };
  }
  const m = g.member(name);
  if (m) return { kind: 'member', m };
  const { applicants, contacts, former } = g.player.guild;
  const applicant = applicants.find((x) => x.name === name);
  const c = applicant ?? contacts.find((x) => x.name === name);
  if (c) return { kind: 'contact', e: { c, applicant: !!applicant } };
  const f = former.find((x) => x.name === name);
  return f ? { kind: 'former', c: f } : null;
}

/** What the hero has with someone of the group: the bosses killed together in the dungeon, or the quests a road partner has left; '' otherwise. */
export function withYou(g: Game, m: Mate): string {
  if (g.mode === 'dungeon' && g.run) {
    const bosses = g.run.bossesWith?.[m.name] ?? 0;
    return `<div>${tr`${bosses} boss tué${pl(bosses)} ensemble`}</div>`;
  }
  if (m.temp && g.mode === 'zone') {
    const left = m.questsLeft ?? 0;
    return `<div>${tr`Encore ${left} quête${pl(left)} avec toi`}</div>`;
  }
  return '';
}

/** The recruiting verdict on someone of the group, in the contact pane's words: another guild, a tag seen that bars them, the renown, a full roster, else the chance and when. */
export function verdict(g: Game, m: Mate): string {
  const bad = (s: string): string => `<div class="pbad">✗ ${esc(s)}</div>`;
  if (m.rivalGuild) return bad(tr('Membre d’une autre guilde.'));
  const barred = m.known.find((t) => t === 'ninja' || t === 'carry');
  if (barred) return bad(tr`« ${g.content.traits[barred]} » vu : on ne le recrute pas.`);
  if (renownRefusal(g, m)) return bad(tr('Vise une guilde plus renommée.'));
  const full = recruitBlock(g);
  if (full) return bad(full);
  const c: ContactSave = { name: m.name, cls: m.cls, role: m.role, level: m.level ?? g.player.level, traits: [...m.traits], known: [...m.known], ...(m.affinity !== undefined ? { aff: m.affinity } : {}) };
  const when = g.mode === 'dungeon' ? tr('Tu pourras l’inviter à la fin du donjon.') : tr('Tu pourras l’inviter à son départ du groupe.');
  return `<div style="color:#4cc75a">${tr`Peut-être : ${Math.round(contactChance(g, c) * 100)} % de chances.`}</div>${dim(when)}`;
}

/** A member's loyalty, its drift and the threshold under which they go. A former member has none: it is not saved. */
function loyaltyRows(g: Game, m: GuildMember): string {
  const leave = tr`Sous ${CONFIG.guild.leaveBelowLoyalty}, ils s’en vont.`;
  return stat(tr('Loyauté'), Math.round(m.loyalty), m.loyalty, loyaltyColor(m), `${driftLine(g)} ${leave}`, esc(driftShort(g))) + dim(leave);
}

/** The top of the tab: who they are and where they stand. */
export function profileHead(g: Game, s: ProfileSubject): string {
  if (s.kind === 'member') {
    const m = s.m;
    const st = stateOf(m);
    return (
      identity(g, { name: m.name, cls: m.cls, race: m.race, gender: m.gender, level: m.level, role: m.role, star: evalMark(m) + star(g, m.known ?? m.traits, m.traits) }) +
      `<div title="${esc(st.text)}"><span class="pdot" style="background:${st.color}"></span> ${esc(st.text)}${g.player.companion === m.name ? tr(' · avec toi') : ''} · <span class="pdim">${esc(assiduity(m))}</span></div>` +
      loyaltyRows(g, m)
    );
  }
  if (s.kind === 'stranger') {
    const m = s.m;
    return (
      identity(g, { name: m.name, cls: m.cls, race: m.race, gender: m.gender, level: m.level ?? g.player.level, role: m.role, star: star(g, m.known, m.traits) }) +
      (m.rivalGuild ? `<div style="color:#fff">${esc(`<${m.rivalGuild}>`)}</div>` : '')
    );
  }
  const c = s.kind === 'contact' ? s.e.c : s.c;
  const look = mateLook(g.content, g.player.race, c.name, c.cls);
  const state = s.kind === 'former' ? formerLine(g, s.c) : s.e.applicant ? tr('Candidat : cherche une guilde') : tr('Contact');
  return (
    identity(g, { name: c.name, cls: c.cls, race: look.race, gender: look.gender, level: c.level, role: c.role, star: star(g, c.known, c.traits) }) +
    `<div>${esc(state)}</div>`
  );
}

/** A member's blocks: since when, gear, mastery, what you did together, professions, tags, then the training, the trial and a rival's offer as text. */
function memberBody(g: Game, m: GuildMember): string {
  const founded = g.player.guild.founded;
  const since = `<div>${tr`${founded ? tr('Membre') : tr('Recrue')} depuis le ${dateText(m.since)}`}</div>`;
  const offer = founded ? courtText(g, m) : '';
  return (
    block(founded ? '' : tr('Recrue · signera la charte'), since) +
    block('', memberGearRows(g, m)) +
    block('', masteryRows(g, m, masteryShown(m, m.insight ?? 0))) +
    block(tr('Avec toi'), doneWithYou(g, m)) +
    professionsBlock(g, m) +
    block(tr('Étiquettes'), mindBlock(m) + tagList(g, m.traits, m.known ?? m.traits, tr('Aucune'))) +
    (founded ? block(tr('Entraînement'), trainingRows(m, (kind) => trainText(g, m, kind))) : '') +
    (founded && m.trial ? block('', trialText(g, m)) : '') +
    (offer ? block('', offer) : '')
  );
}

/** A contact's, an applicant's or a former member's blocks: the verdict and where you met, gear, mastery, professions, tags. */
function outsideBody(g: Game, e: Entry, insight?: number, insightPvp?: number): string {
  const c = e.c;
  const { gender } = mateLook(g.content, g.player.race, c.name, c.cls);
  const met = metLine(g, c);
  return (
    block(tr('Verdict'), verdictLine(g, e, declineReason(g, e)) + (met ? `<div>${met}</div>` : '')) +
    block('', seenGearRows(g, c)) +
    block('', outsideMasteryRows(g, { name: c.name, traits: c.traits, gender, insight, insightPvp })) +
    professionsBlock(g, c) +
    block(tr('Étiquettes vues'), tagList(g, c.traits, c.known, tr('Aucune vue')))
  );
}

/** The blocks of someone of the group who is not of the guild. */
function strangerBody(g: Game, m: Mate): string {
  const level = m.level ?? g.player.level;
  const rec = recommendedGs(level);
  const gs = gearScoreOf(g.content, { name: m.name, cls: m.cls, role: m.role, level, mastery: masteryOf(m.name, m.traits), traits: m.traits }, peekGear(g, m));
  const mine = withYou(g, m);
  return (
    block(tr('Recrutement'), verdict(g, m)) +
    block('', stat(tr('Équipement'), gs, (gs / rec) * 100, gsColor(gs, rec), GS_TIP) + dim(tr`conseillé ${rec}`)) +
    block('', outsideMasteryRows(g, { name: m.name, traits: m.traits, gender: m.gender })) +
    (mine ? block(tr('Avec toi'), mine) : '') +
    professionsBlock(g, { name: m.name, level }) +
    block(tr('Étiquettes'), tagList(g, m.traits, m.known, tr('Aucune vue')))
  );
}

/** The blocks under the head, one after the other in the frame's one scrolling list. */
export function profileBody(g: Game, s: ProfileSubject): string {
  switch (s.kind) {
    case 'member':
      return memberBody(g, s.m);
    case 'contact':
      return outsideBody(g, s.e);
    case 'former':
      return outsideBody(g, { c: s.c, applicant: false, former: true }, s.c.insight, s.c.insightPvp);
    case 'stranger':
      return strangerBody(g, s.m);
  }
}
