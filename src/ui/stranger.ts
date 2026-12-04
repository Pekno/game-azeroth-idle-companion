import { classColor } from '../content/index.ts';
import type { Game } from '../sim/game.ts';
import { contactChance, recruitBlock, renownRefusal } from '../sim/guild.ts';
import { mateLook } from '../sim/hero.ts';
import { recommendedGs } from '../sim/levels.ts';
import { masteryOf } from '../sim/mastery.ts';
import { gearScoreOf, peekGear } from '../sim/mate-gear.ts';
import type { ContactSave, Mate } from '../sim/types.ts';
import { block, dim, GS_TIP, identity, professionsShort, star, stat, tagList } from './profile.ts';
import { openInspect, groupOf } from './inspect.ts';
import { $, claimLine, esc, gsColor, MASTERY_PVP_TIP, MASTERY_TIP } from './kit.ts';
import { onLifeEnd } from './life.ts';
import { screenW } from './screen.ts';
import { xButton } from './frame.ts';
import { hideTip } from './tooltip.ts';
import { renderWin, toggleWin } from './windows.ts';
import type { App } from './types.ts';

/*
 * « Profil » in the unit menu (ui/unit-menu.ts): the member pane's blocks for someone of the group who is not of the guild, a road
 * partner or a dungeon stranger, in a small window `#wProfile` beside Inspect (ui/inspect.ts), so both can be open together.
 * It is drawn on the tooltip's own bordered dialog (the client's unit popup look, styles/main/stranger-profile/stranger-profile.css): the game has
 * no 256-px social frame to put it on. Read-only, like Inspect: it sends nothing, shows no mastery (« ? » and what they say of
 * themselves) and follows the group (the `party` change flag, every quarter second): it closes when the person has left.
 * On a guild member « Profil » opens the guild window on their row instead (`showMember`).
 */

/** The person shown (their name is their ID), or null while the window is closed. */
let shown: string | null = null;
/** What the window holds now, to draw it again only when it changes. */
let drawn = '';

/** Someone of the group by name: not the hero, a pet or someone who has left. */
const strangerOf = (g: Game, name: string): Mate | null => groupOf(g).find((x) => x.name === name && !x.me && !x.pet && !x.gone) ?? null;

/** What the hero has with them: the bosses killed together in the dungeon, or the quests a road partner has left. */
function withYou(g: Game, m: Mate): string {
  if (g.mode === 'dungeon' && g.run) {
    const bosses = g.run.bossesWith?.[m.name] ?? 0;
    return `<div>${bosses} boss tué${bosses > 1 ? 's' : ''} ensemble</div>`;
  }
  if (m.temp && g.mode === 'zone') {
    const left = m.questsLeft ?? 0;
    return `<div>Encore ${left} quête${left > 1 ? 's' : ''} avec toi</div>`;
  }
  return '';
}

/** The recruiting verdict, in the contact pane's words: another guild, a tag seen that bars them, the renown, a full roster, else the chance and when. */
function verdict(g: Game, m: Mate): string {
  const bad = (s: string): string => `<div class="pbad">✗ ${esc(s)}</div>`;
  if (m.rivalGuild) return bad('Membre d’une autre guilde.');
  const barred = m.known.find((t) => t === 'ninja' || t === 'carry');
  if (barred) return bad(`« ${g.content.traits[barred]} » vu : on ne le recrute pas.`);
  if (renownRefusal(g, m)) return bad('Vise une guilde plus renommée.');
  const full = recruitBlock(g);
  if (full) return bad(full);
  const c: ContactSave = { name: m.name, cls: m.cls, role: m.role, level: m.level ?? g.player.level, traits: [...m.traits], known: [...m.known], ...(m.affinity !== undefined ? { aff: m.affinity } : {}) };
  const when = g.mode === 'dungeon' ? 'Tu pourras l’inviter à la fin du donjon.' : 'Tu pourras l’inviter à son départ du groupe.';
  return `<div style="color:#4cc75a">Peut-être : ${Math.round(contactChance(g, c) * 100)} % de chances.</div>${dim(when)}`;
}

/** The window's inside: the member pane's blocks for a stranger, then the two buttons. */
function profileHTML(g: Game, m: Mate): string {
  const level = m.level ?? g.player.level;
  const col = classColor(g.content, m.cls);
  const rec = recommendedGs(level);
  const look = mateLook(g.content, g.player.race, m.name, m.cls);
  const gs = gearScoreOf(g.content, { name: m.name, cls: m.cls, role: m.role, level, mastery: masteryOf(m.name, m.traits), traits: m.traits }, peekGear(g, m));
  const mine = withYou(g, m);
  const jobs = professionsShort(g, { name: m.name, level });
  return (
    `<div class="strh"><span style="color:${col}">${esc(m.name)}</span>${xButton('data-profile-close aria-label="Fermer"', '', 'strx', 2)}</div>` +
    `<div class="gpanei">` +
    `<div class="pblock">${identity(g, { name: m.name, cls: m.cls, race: m.race, gender: m.gender, level, role: m.role, star: star(g, m.known, m.traits) })}` +
    (m.rivalGuild ? `<div style="color:#fff">${esc(`<${m.rivalGuild}>`)}</div>` : '') +
    `</div>` +
    block('', stat('Équipement', gs, (gs / rec) * 100, gsColor(gs, rec), GS_TIP) + dim(`conseillé ${rec}`) +
      // Nobody outside the guild is read: « ? » and what they say of themselves.
      `<div class="pstat" title="${esc(MASTERY_TIP)}"><span class="plab">Maîtrise JcE</span><b class="pword">?</b></div>` +
      dim(esc(claimLine(g, { name: m.name, traits: m.traits, gender: look.gender }))) +
      `<div class="pstat" title="${esc(MASTERY_PVP_TIP)}"><span class="plab">Maîtrise JcJ</span><b class="pword">?</b></div>` +
      (jobs ? dim(`Métiers : ${esc(jobs)}`) : '')) +
    (mine ? block('Avec toi', mine) : '') +
    block('Recrutement', verdict(g, m)) +
    block('Étiquettes', tagList(g, m.traits, m.known, 'Aucune vue')) +
    `<div class="strf"><button class="btn" data-profile-inspect="${esc(m.name)}">Inspecter</button><button class="btn" data-profile-close>Fermer</button></div>` +
    `</div>`
  );
}

/** Closes the window. */
export function closeProfile(): void {
  if (shown === null) return;
  shown = null;
  drawn = '';
  const el = $('wProfile');
  el.hidden = true;
  el.innerHTML = '';
}

/** Whether the window is open. */
export const profileOpen = (): boolean => shown !== null;

/** Inspect's left (styles/main/common/framed-windows.css) and its width when it isn't open to be measured. */
const INSPECT_LEFT = 785;
const INSPECT_W = 351;
const PROFILE_W = 256;
const GAP = 6;

/**
 * Where the window goes: right of Inspect when the screen has the room (a wide screen: the guild window, from 188 to 779, stays clear),
 * else on Inspect's left (the CSS's 523, over the guild window's pane when both are open).
 */
function place(el: HTMLElement): void {
  const inspect = document.getElementById('wInspect');
  const right = INSPECT_LEFT + (inspect && !inspect.hidden && inspect.offsetWidth ? inspect.offsetWidth : INSPECT_W) + GAP;
  el.style.left = right + PROFILE_W + GAP <= screenW() ? `${right}px` : '';
}

/** Draws the window again if what it holds changed; closes it when the person has left the group. Cheap: called on the `party` flag and every quarter second. */
export function refreshProfile(app: App): void {
  if (shown === null) return;
  const m = strangerOf(app.game, shown);
  if (!m) {
    closeProfile();
    return;
  }
  const html = profileHTML(app.game, m);
  if (html === drawn) return;
  drawn = html;
  const el = $('wProfile');
  el.innerHTML = html;
  el.hidden = false;
  place(el);
}

/** « Profil » on a guild member: the guild window on its roster tab with them picked. */
function showMember(app: App, name: string): void {
  app.ui.guildTab = 'roster';
  app.ui.guildSel = name;
  if (app.ui.win !== 'wGuild') toggleWin(app, 'wGuild');
  else renderWin(app, 'wGuild');
}

/** « Profil » from the unit menu: a guild member's row, else a stranger's window (nobody else: nothing). */
export function openProfile(app: App, name: string): void {
  if (app.game.member(name)) {
    showMember(app, name);
    return;
  }
  if (!strangerOf(app.game, name)) return;
  shown = name;
  drawn = '';
  refreshProfile(app);
  hideTip();
}

/** The × and « Fermer » close the window; « Inspecter » opens Inspect beside it. */
export function bindProfile(app: App): void {
  $('wProfile').addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('[data-profile-close]')) return closeProfile();
    const insp = t.closest<HTMLElement>('[data-profile-inspect]');
    if (insp) openInspect(app, insp.dataset.profileInspect!);
  });
}

/** A logout tears the screen down (ui/life.ts). */
onLifeEnd(() => {
  shown = null;
  drawn = '';
});
