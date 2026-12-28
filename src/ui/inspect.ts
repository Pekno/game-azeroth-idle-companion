import { tr } from '../i18n/index.ts';
import { art, im } from '../assets/index.ts';
import { heroFace } from '../render/monsters.ts';
import { classColor } from '../content/index.ts';
import { STAT_KEYS } from '../content/types.ts';
import { mateSpec, actorSprite } from '../render/actor.ts';
import { POWER_MAX } from '../render/power.ts';
import type { Game } from '../sim/game.ts';
import { classAndRace, className, raceById, raceName } from '../sim/hero.ts';
import { guildTagOf } from '../sim/guild.ts';
import { mateMastery, matePvpMastery } from '../sim/mastery.ts';
import { recommendedGs, underRecommended } from '../sim/levels.ts';
import { averageItemLevel, gearScoreOf, peekGear, peekMemberGear, personUnit, wornItems, type Who } from '../sim/mate-gear.ts';
import { heroSheet, powerOf, STAT_NAME } from '../sim/scale.ts';
import { thousands } from '../sim/text.ts';
import { lifeSignal } from './life.ts';
import { buildLine, personBuild, type Build } from './inspect-build.ts';
import { talentTipHTML, treeHTML } from './talent-tree.ts';
import type { ClassId, Gear, Gender, Role, Trait } from '../sim/types.ts';
import type { Art } from '../assets/index.ts';
import type { TalentTab } from '../content/types.ts';
import { DOLL_SLOTS } from '../sim/types.ts';
import { dollSlot, paintedTabs } from './character.ts';
import { contactMate } from './profile.ts';
import { groupOf, profileBody, profileHead, profileSubject, type ProfileSubject } from './profile-tab.ts';
import { traitTags } from './overlays.ts';
import { personRank, rankTitle } from '../sim/honor.ts';
import { heroSide } from '../sim/loot-conditions.ts';
import { bindBars, frameArt, frameTitle, frameX, ringImg, scrollPart, setFramed, syncBars, wellButton } from './frame.ts';
import { $, artImg, at, esc, frameImg, FRAME_K, gsColor, masteryShown, modelSprite, POWER_NAME, RL } from './kit.ts';
import { hideTip, placeTip, tipHTML } from './tooltip.ts';
import type { App } from './types.ts';
import { onLifeEnd } from './life.ts';
import { contentItem } from './wishlist.ts';

/*
 * The inspect window: the client's Inspect, a read-only paper doll of someone the hero meets: a teammate in the zone, a
 * dungeon or a raid, a guild member (a recruit before the charter). It is the character window's frame (ui/character.ts) with their face, their
 * name, their class and level, their real items on the slots (their tooltips), their sprite, and their sheet: the five
 * stats, life, power, armor, damage, gear score and average item level. Its tabs sit on the three painted tabs of that frame
 * (the Talents and Profil pages, on other frames, keep buttons under theirs). It offers nothing the hero's own window does (no
 * equip, no respec, no drag, no Dungeon Set, reputations or mount). Its third tab, « Profil », is their whole profile (ui/profile-tab.ts) on the client's
 * « looking for more » frame. It sends no command: it only reads the game, and reads
 * a person's gear without making it (sim/mate-gear.ts peekGear), so looking at someone never changes a fight or a replay.
 * « Inspecter » in the unit menu (ui/unit-menu.ts: a right click on a party frame, a raid seat or a guild row) opens it; it closes
 * with its ×, Escape, or when the person is gone.
 */

/** Everything the window needs to know of someone. */
interface Person {
  name: string;
  /** Their honor rank's title (« Sergeant »), none without a rank. */
  title?: string;
  cls: ClassId;
  race: string;
  gender: Gender;
  role: Role;
  level: number;
  gear: Gear;
  /** How the hero knows them: « Membre de ta guilde », « Recrue de ta future guilde » … or ''. */
  tag: string;
  /** The guild they wear, the hero's own or another (sim/guild.ts guildTagOf). */
  guild?: string;
  /** The guild is the hero's: green, as the plates show it. */
  guildOwn?: boolean;
  /** Their mastery as the window shows it: what the evaluation allows (a member: ui/kit.ts masteryShown), « ? » for anyone else. */
  mastery: string;
  /** The same for their JcJ Maîtrise (by the evaluation's JcJ half). */
  pvpMastery: string;
  /** The tags of theirs the hero has seen. */
  known: readonly Trait[];
}

/** The person being inspected (their name is their ID), or null while the window is closed. */
let inspected: string | null = null;
/** The tab under the frame (« Personnage », the paper doll, « Talents », the trees, or « Profil ») and the tree shown (a talent tab's id; null: the one with the most points). */
let page: 'doll' | 'talents' | 'profile' = 'doll';
let treeId: number | null = null;
/** What the window shows now, to draw it again only when it changes. */
let drawn = '';
/** Whose profile the window shows, so a redraw of the same one keeps its scroll. */
let scrolled: string | null = null;
/** The items on the slots, for their tooltips. */
let shown: ReturnType<typeof wornItems> = {};

/** How the hero knows a member: of the founded guild, or a recruit of the guild-to-be. */
const memberTag = (g: Game): string => (g.player.guild.founded ? tr('Membre de ta guilde') : tr('Recrue de ta future guilde'));

/** Someone by name: in the group (a pet, the hero and those who left are nobody), else a member of the hero's. */
function personOf(g: Game, name: string): Person | null {
  const p = personBare(g, name);
  if (p) p.title = rankTitle(heroSide(g), personRank(p.name, p.level)) || undefined;
  return p;
}

function personBare(g: Game, name: string): Person | null {
  const m = groupOf(g).find((x) => x.name === name && !x.me && !x.pet && !x.gone);
  if (m) {
    const tag = m.guild ? memberTag(g) : '';
    // The hero's own people show what the evaluation allows (members), a stranger or a contact « ? ».
    const saved = m.guild || m.comp ? g.member(m.name) : undefined;
    const mastery = saved ? masteryShown({ name: saved.name, traits: saved.traits, mastery: mateMastery(g, m) }, saved.insight ?? 0).text : '?';
    const pvpMastery = saved ? masteryShown({ name: saved.name, traits: saved.traits, pvpMastery: matePvpMastery(g, m) }, saved.insightPvp ?? 0, 'pvp').text : '?';
    return { name: m.name, cls: m.cls, race: m.race, gender: m.gender, role: m.role, level: m.level ?? g.player.level, gear: peekGear(g, m), tag, guild: guildTagOf(g, m), guildOwn: !!m.guild, mastery, pvpMastery, known: m.known ?? m.traits };
  }
  const gm = g.member(name);
  if (!gm) {
    // A contact or an applicant of the guild's « Recrutement » tab.
    const c = [...g.player.guild.applicants, ...g.player.guild.contacts, ...g.player.guild.former].find((x) => x.name === name);
    if (!c) return null;
    const m = contactMate(g, c);
    const applicant = g.player.guild.applicants.includes(c);
    const former = g.player.guild.former.find((x) => x === c);
    // A former member keeps the evaluation they had; a contact or an applicant is never read.
    return { name: c.name, cls: c.cls, race: m.race, gender: m.gender, role: c.role, level: c.level, gear: peekGear(g, m), tag: applicant ? tr('Candidat') : former ? tr('Ancien membre') : tr('Contact'), mastery: former ? masteryShown(former, former.insight ?? 0).text : '?', pvpMastery: former ? masteryShown(former, former.insightPvp ?? 0, 'pvp').text : '?', known: c.known };
  }
  const tag = memberTag(g);
  return { name: gm.name, cls: gm.cls, race: gm.race, gender: gm.gender, role: gm.role, level: gm.level, gear: peekMemberGear(g.content, gm), tag, guild: g.player.guild.founded ? g.player.guild.name : undefined, guildOwn: true, mastery: masteryShown(gm, gm.insight ?? 0).text, pvpMastery: masteryShown(gm, gm.insightPvp ?? 0, 'pvp').text, known: gm.known ?? gm.traits };
}


/** The sheet under the model, in the character window's rows: the five stats and the role, life, power, armor, damage, score and average item level. */
function sheetBlock(g: Game, p: Person, who: Who): string {
  const c = g.content;
  const s = heroSheet(c, { cls: p.cls, race: p.race, level: p.level, equipment: shown });
  // Their unit as a fight builds it (the build of their name): the life, mana, armor and stats their talents give are in the rows.
  const unit = personUnit(c, { ...who, race: p.race, rotation: [] }, p.gear);
  const u = unit.stats;
  const bare = personUnit(c, { ...who, race: p.race, rotation: [], talentSet: null }, p.gear).stats;
  // One cell: its label left, its value right, both in one column; what is too long ends in « … » and says itself in the tooltip (ui/sheet-tips.ts).
  const row = (name: string, v: string, cls = '') => `<div class="cs"><span>${name}</span><b${cls ? ` class="${cls}"` : ''}>${v}</b></div>`;
  const stats = STAT_KEYS.map((k) => row(STAT_NAME[k], thousands(Math.round(u[k])), s.gear[k] > 0 || Math.round(u[k]) > Math.round(bare[k]) ? 'up' : ''));
  const kind = powerOf(c, p.cls);
  const power = kind === 'mana' ? row(tr('Mana'), s.mana === null ? '—' : thousands(unit.manaMax)) : row(POWER_NAME[kind], String(POWER_MAX));
  const d = s.dmg;
  const gs = gearScoreOf(c, who, p.gear);
  const rec = recommendedGs(p.level);
  const score = `<div class="cs"><span>${tr`Score`}</span><b style="color:${gsColor(gs, rec, underRecommended(gs, p.level))}">${gs}</b></div>`;
  const ilvl = averageItemLevel(c, p.gear);
  const left = [...stats, row(tr('Maîtrise JcE'), p.mastery), row(tr('Maîtrise JcJ'), p.pvpMastery)];
  const right = [
    row(tr('Vie'), thousands(u.hpMax)),
    power,
    row(tr('Armure'), thousands(Math.round(u.armor))),
    row(tr('Dégâts'), d ? `${d.min} - ${d.max}` : '—'),
    score,
    row(tr('Niv. d’objet'), ilvl ? String(Math.round(ilvl)) : '—'),
  ];
  return `<div class="cstat2"><div>${left.join('')}</div><div>${right.join('')}</div></div>`;
}

/** The window's content for someone: the character window's frame, on their items. */
function inspectFramed(app: App, p: Person, build: Build): string {
  const g = app.game;
  const f = frameArt('charFrame');
  const A = f.areas;
  const col = classColor(g.content, p.cls);
  const race = raceById(g.content, p.race);
  const who: Who = { name: p.name, cls: p.cls, role: p.role, level: p.level };
  shown = wornItems(g.content, who, p.gear);
  const glow = artImg(art('slotHighlight'), 'bhl');
  const slots = DOLL_SLOTS.map((k) => dollSlot(g, k, A[k], glow, shown, () => '')).join('');
  const sprite = actorSprite(mateSpec(g.content, p), 'idle', 0, { front: true }).c;
  const img = modelSprite(sprite, A.model);
  return (
    ringImg(heroFace(g.content, p), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, esc(p.title ? `${p.title} ${p.name}` : p.name)) +
    frameX(`data-inspect-close aria-label="${tr('Fermer')}"`, A.close) +
    `<div class="clevel" style="${at(A.level)}"><span>${tr`${race ? classAndRace(`<span style="color:${col}">${esc(className(g.content, p.cls, p.gender))}</span>`, esc(raceName(race, p.gender))) : `<span style="color:${col}">${esc(className(g.content, p.cls, p.gender))}</span>`} de niveau ${p.level}`}</span></div>` +
    slots +
    `<div class="cmodel" style="${at(A.model)}"><div class="xtitle">${p.guild ? `<div style="color:${p.guildOwn ? '#40fb40' : '#fff'}">${esc(`<${p.guild}>`)}</div>` : ''}${p.tag ? `<div style="color:#ffd100">${esc(p.tag)}</div>` : ''}${p.known.length ? `<div class="ctags">${traitTags(g, p.known)}</div>` : ''}<div class="csrole">${im(RL[p.role].ic, 11)} ${esc([RL[p.role].n, buildLine(build)].filter(Boolean).join(' · '))}</div></div>${img}</div>` +
    `<div class="cstats" style="${at(A.stats)}">${sheetBlock(g, p, who)}</div>` +
    paintedTabs('itab', tabList(g, p), page)
  );
}

/** The window's tabs: « Personnage », « Talents » and, for someone with a profile, « Profil ». */
function tabList(g: Game, p: Person): Array<readonly [id: NonNullable<typeof page>, label: string]> {
  const tabs: Array<readonly [NonNullable<typeof page>, string]> = [['doll', tr('Personnage')], ['talents', tr('Talents')]];
  if (profileSubject(g, p.name)) tabs.push(['profile', tr('Profil')]);
  return tabs;
}

/** The talent and the finder's frames' tabs under them, drawn as the other windows' (ui/talents.ts): charFrame paints its own. */
function tabsBar(g: Game, p: Person, f: Art): string {
  const t = (id: typeof page, label: string): string => `<button class="cat ftab${page === id ? ' on' : ''}" data-itab="${id}" role="tab" aria-selected="${page === id}">${label}</button>`;
  return `<div class="ftabs" role="tablist" style="top:${f.height * FRAME_K - 9}px">${tabList(g, p).map(([id, label]) => t(id, label)).join('')}</div>`;
}

/** The tree shown in the Talents tab: the one picked, else the one with the most points. */
const shownTree = (b: Build): TalentTab | null => b.tabs.find((t) => t.id === treeId) ?? b.first;

/** The window on the Talents tab: the talent window's frame, on their build, read-only. */
function talentsFramed(app: App, p: Person, build: Build): string {
  const g = app.game;
  const f = frameArt('talentFrame');
  const A = f.areas;
  const tab = shownTree(build);
  const tree = tab ? treeHTML(g.content, p.cls, p.level, tab, build.have, 'view', A.tree) : '';
  const top = (t: TalentTab, i: number): string =>
    `<button class="ttab${tab?.id === t.id ? ' on' : ''}" data-itree="${t.id}" role="tab" aria-selected="${tab?.id === t.id}">${esc(t.name)} ${build.split[i]}</button>`;
  return (
    ringImg(heroFace(g.content, p), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, esc(p.title ? `${p.title} ${p.name}` : p.name)) +
    frameX(`data-inspect-close aria-label="${tr('Fermer')}"`, A.close) +
    tree +
    `<div class="ttabs" role="tablist" style="left:${A.tree[0] * FRAME_K}px;top:calc(${A.tree[1] * FRAME_K}px - var(--ttab-h) + 4px);width:${A.tree[2] * FRAME_K}px">${build.tabs.map(top).join('')}</div>` +
    `<div class="tpts" style="${at(A.points)}">${tr`Talents :`} <b>${build.split.join(' / ')}</b></div>` +
    tabsBar(g, p, f)
  );
}

/** The window on the Profil tab: the finder's frame, their head on its band, their blocks in its scrolling list, how the hero knows them on its strip. Read-only. */
function profileFramed(app: App, p: Person, head: string, body: string): string {
  const g = app.game;
  const f = frameArt('lfgFrame');
  const A = f.areas;
  return (
    ringImg(heroFace(g.content, p), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, esc(p.title ? `${p.title} ${p.name}` : p.name)) +
    frameX(`data-inspect-close aria-label="${tr('Fermer')}"`, A.close) +
    `<div class="iprohead gpanei" style="${at(A.head)}">${head}</div>` +
    scrollPart('iprolist', A.list, A.listBar, `<div class="gpanei">${body}</div>`) +
    `<div class="iprostrip" style="${at(A.strip)}">${esc(p.tag)}</div>` +
    wellButton(A.button3, tr('Fermer'), 'data-inspect-close') +
    tabsBar(g, p, f)
  );
}

/** Item tooltips on the slots: the items the person wears, in the game's tooltip without what speaks of the hero. */
function hookItems(app: App, el: HTMLElement): void {
  el.querySelectorAll<HTMLElement>('[data-slot] img[data-tip]').forEach((x) => {
    const it = shown[x.closest<HTMLElement>('[data-slot]')!.dataset.slot as keyof typeof shown];
    if (!it) return;
    x.addEventListener('pointerenter', () => placeTip(tipHTML(app.game, it, true), x));
    x.addEventListener('pointerleave', hideTip);
  });
}

/** Item tooltips on the profile's last items won (`data-pid`), as the guild's pane shows them. */
function hookGot(app: App, el: HTMLElement): void {
  el.querySelectorAll<HTMLElement>('[data-pid]').forEach((x) => {
    x.addEventListener('pointerenter', () => {
      const it = contentItem(app.game, x.dataset.pid!);
      if (it) placeTip(tipHTML(app.game, it, true), x);
    });
    x.addEventListener('pointerleave', hideTip);
  });
}

/** Whether the window is open. */
export const inspectOpen = (): boolean => inspected !== null;

/** The tab the window is on, or null while it is closed. */
export const inspectPage = (): typeof page | null => (inspected === null ? null : page);

/** Whose window is open, or null. */
export const inspectedName = (): string | null => inspected;

/** Closes the window. */
export function closeInspect(): void {
  if (inspected === null) return;
  inspected = null;
  drawn = '';
  scrolled = null;
  const el = $('wInspect');
  el.hidden = true;
  el.innerHTML = '';
  hideTip();
}

/** Draws the window for the person inspected, if it changed; closes it if they are gone. Cheap: called every quarter second. */
export function refreshInspect(app: App): void {
  if (inspected === null) return;
  const p = personOf(app.game, inspected);
  if (!p) {
    closeInspect();
    return;
  }
  const subject = page === 'profile' ? profileSubject(app.game, p.name) : null;
  if (page === 'profile' && !subject) page = 'doll';
  if (subject) drawProfile(app, p, subject);
  else drawSheet(app, p);
}

/** The paper doll or the trees, drawn again when what they show changes. */
function drawSheet(app: App, p: Person): void {
  const build = personBuild(app.game.content, p);
  const tree = page === 'talents' ? shownTree(build)?.id : 0;
  const sig = `${page}|${tree}|${p.title}|${p.name}|${p.level}|${p.tag}|${p.guild}|${p.mastery}|${p.pvpMastery}|${p.known.length}|${DOLL_SLOTS.map((k) => p.gear[k] ?? '').join(',')}`;
  if (sig === drawn) return;
  drawn = sig;
  scrolled = null;
  const el = showFrame(page === 'talents' ? 'talentFrame' : 'charFrame');
  el.innerHTML = page === 'talents' ? talentsFramed(app, p, build) : inspectFramed(app, p, build);
  el.hidden = false;
  hideTip();
  if (page === 'doll') hookItems(app, el);
}

/** The profile, compared by its own markup, so loyalty or what was done together redraws it live and nothing else does. */
function drawProfile(app: App, p: Person, s: ProfileSubject): void {
  const head = profileHead(app.game, s);
  const body = profileBody(app.game, s);
  const sig = `${page}|${p.title}|${p.name}|${p.tag}|${head}|${body}`;
  if (sig === drawn) return;
  drawn = sig;
  const el = showFrame('lfgFrame');
  const top = scrolled === p.name ? (el.querySelector<HTMLElement>('.iprolist')?.scrollTop ?? 0) : 0;
  scrolled = p.name;
  el.innerHTML = profileFramed(app, p, head, body);
  el.hidden = false;
  hideTip();
  el.querySelector<HTMLElement>('.iprolist')!.scrollTop = top;
  bindBars(el);
  syncBars(el);
  hookGot(app, el);
}

/** Sizes the window to the tab's frame. */
function showFrame(id: 'charFrame' | 'talentFrame' | 'lfgFrame'): HTMLElement {
  const el = $('wInspect');
  el.classList.toggle('tlframed', id === 'talentFrame');
  el.classList.toggle('iproframed', id === 'lfgFrame');
  setFramed(el, frameArt(id), 'inspframed');
  return el;
}

/** Opens the window on someone (the hero, a pet, someone gone: nothing), on `tab` when one is asked for. */
export function openInspect(app: App, name: string, tab?: typeof page): void {
  if (!personOf(app.game, name)) return;
  if (inspected !== name) {
    page = 'doll';
    treeId = null;
  }
  if (tab) page = tab;
  inspected = name;
  drawn = '';
  refreshInspect(app);
}

/** The × closes the window (a right click on a frame opens it through the unit menu: ui/unit-menu.ts). */
export function bindInspect(app: App): void {
  $('wInspect').addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('[data-inspect-close]')) return closeInspect();
    const tab = t.closest<HTMLElement>('[data-itab]');
    const tree = t.closest<HTMLElement>('[data-itree]');
    if (!tab && !tree) return;
    if (tab) page = tab.dataset.itab as typeof page;
    if (tree) treeId = Number(tree.dataset.itree);
    refreshInspect(app);
  });
  // The talents' tooltips, on hover and focus (read-only: no click, no menu). Delegated: the tab is drawn again at every change.
  const signal = lifeSignal();
  const root = $('screen');
  const of = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? t.closest<HTMLElement>('#wInspect [data-talent]') : null);
  const show = (el: HTMLElement): void => {
    const html = talentTip(app, Number(el.dataset.talent));
    if (html) placeTip(html, el);
  };
  const hide = (e: Event, el: HTMLElement | null): void => {
    if (el && !(e instanceof PointerEvent && e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) hideTip();
  };
  root.addEventListener('pointerover', (e) => {
    const el = of(e.target);
    if (el) show(el);
  }, { signal });
  root.addEventListener('pointerout', (e) => hide(e, of(e.target)), { signal });
  root.addEventListener('focusin', (e) => {
    const el = of(e.target);
    if (el) show(el);
  }, { signal });
  root.addEventListener('focusout', (e) => hide(e, of(e.target)), { signal });
}

/** The tooltip of a talent of the person inspected: their rank, this rank's effect and the next, an active talent's spell at their stats; no click hint, no lock reason. */
function talentTip(app: App, id: number): string | null {
  const g = app.game;
  const p = inspected === null ? null : personOf(g, inspected);
  const def = g.content.talents[id];
  if (!p || !def) return null;
  const build = personBuild(g.content, p);
  const who: Who = { name: p.name, cls: p.cls, role: p.role, level: p.level };
  const unit = def.line ? personUnit(g.content, { ...who, race: p.race, rotation: [] }, p.gear) : null;
  return talentTipHTML(g.content, def, build.have[id] ?? 0, unit);
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  inspected = null;
  drawn = '';
  scrolled = null;
  page = 'doll';
  treeId = null;
  shown = {};
});
