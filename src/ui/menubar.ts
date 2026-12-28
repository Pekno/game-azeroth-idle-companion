import { pl, tr } from '../i18n/index.ts';
import { castEndOf, type CastEnd } from './cast-end.ts';
import { art, restIcon, spellIcon, type Art } from '../assets/index.ts';
import { heroFace } from '../render/monsters.ts';
import type { Rect } from '../assets/types.ts';
import { spellById } from '../content/index.ts';
import type { SpellDef } from '../content/types.ts';
import { reduced } from '../fx/anim.ts';
import { ROTATION_SLOTS } from '../sim/bar.ts';
import { barViewOf, type BarView } from '../sim/bar-cells.ts';
import { liveFight } from '../sim/auras.ts';
import { fightBlock, idleBlock, slotLook, type IdlePower, type SlotLook } from '../sim/bar-state.ts';
import { HERO_ID } from '../sim/combat-party.ts';
import type { Fight, Unit } from '../sim/combat/types.ts';
import type { Mate } from '../sim/types.ts';
import { emergencyView } from '../sim/hand.ts';
import { castProgress, isInstantFor } from '../sim/combat/spells.ts';
import { activePosture } from '../sim/posture.ts';
import { bagRoom } from '../sim/road.ts';
import { CONFIG } from '../sim/config.ts';
import { isUp, xpPoints } from '../sim/player.ts';
import { xpToLevel } from '../sim/scale.ts';
import { thousands } from '../sim/text.ts';
import { freePoints } from '../sim/talents.ts';
import { barOf, heroForm } from '../sim/trainer.ts';
import { spellName } from './combat-log.ts';
import { bindSpellDrag } from './spell-drag.ts';
import { frameArt } from './frame.ts';
import { $, artImg, at, esc, FRAME_K } from './kit.ts';
import { onScreenResize, screenH, screenW } from './screen.ts';
import { cooldownOf } from './spell-text.ts';
import { bagCooldowns, sweepEl } from './sweep.ts';
import type { App, WinId } from './types.ts';
import { bagSlotCell, hookTips } from './windows.ts';
import { onLifeEnd } from './life.ts';
import { playTour } from './tour.ts';
import { gainedAway, winShown } from './unlocks.ts';

/*
 * The bottom of the screen, the client's main menu bar: the action bar's 12 slots (the hero's rotation: slots 1 to 10 show only
 * the lines the hero can cast now, left to right in the bar's order, each at the highest rank they know; « Manger et boire » in
 * the 11th), the micro menu's ten buttons on their panel, the bag strip (the backpack and the four bags worn), the XP bar's 25
 * bubbles over all three, the faction's creature at each end. Its pieces are laid out from their sizes, at FRAME_K screen pixels per pixel.
 */

/** Lays the gryphons out again for the screen's width (initMenuBar sets it; it is subscribed once). */
let capsPlace: () => void = () => undefined;
let capsHooked = false;

/** The main menu bar's top edge, which the chat sits above (initMenuBar sets it). */
let barTop = 0;

/** The main menu bar's width (initMenuBar sets it): CSS centres it, so its left edge is worked out from the screen's width. */
let barWidth = 0;

/** Where the bag strip's picture starts in its box (the box is the bar's height; the picture is at the bottom of it, initMenuBar sets it). */
let stripTop = 0;
/**
 * How far a gryphon reaches over the bar's end, in screen px: its head, the 9 pixels of the picture past its chest. The chest
 * then stands against the action bar's end with nothing of the scene between them, and the head lies over the XP bar's end,
 * as in the client (tests/unit/micro-menu.test.ts checks it against the picture).
 */
export const CAP_OVERLAP = 27;

/** The stance bar's height over the action bar (0: hidden, ui/stancebar.ts). */
let stanceH = 0;

/** In a raid: its frames reach down to the chat, so the chat gives up height for the stance bar instead of rising over them. */
let chatGivesWay = false;

/** Where the chat stops: above the bottom bars, and the stance bar when it is shown. */
export const chatFloor = (): number => barTop - stanceH;

/** The bottom bars' top edge, and the left edge of the action bar (the stance bar sits over its left end). */
export const barEdges = (): { top: number; left: number } => ({ top: barTop, left: screenW() / 2 - Math.floor(barWidth / 2) });

/** The chat above the bottom bars, 160 px tall (less the stance bar in a raid): over the scene in the zone, over the map's lower left in a dungeon. */
export function placeChat(): void {
  const c = $('chatbox');
  const h = 160 - (chatGivesWay ? stanceH : 0);
  c.style.top = `${chatFloor() - h}px`;
  c.style.height = `${h}px`;
}

/** The stance bar's height changed (shown, hidden), or a raid began or ended: the chat follows. */
export function setStanceHeight(h: number, raid = false): void {
  if (h === stanceH && raid === chatGivesWay) return;
  stanceH = h;
  chatGivesWay = raid;
  placeChat();
}

/* ---------- action bar ---------- */

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='];

/** The rest spell's slot: the one after the rotation's. */
const REST_SLOT = ROTATION_SLOTS;

/** The rest spell's slot shows the food left, like a stack on a WoW action button. */
const restCount = (i: number): string => (i === REST_SLOT ? '<b class="cnt" id="restCnt"></b>' : '');

/** What the bar shows: the hero's class, bar, known spells and pick (it is built again when one changes). */
let barKey = '';
const pickKey = (app: App): string => {
  const k = app.ui.pick;
  return k ? ('slot' in k ? `s${k.slot}` : `l${k.line}`) : '';
};
const keyOf = (app: App): string => {
  const p = app.game.player;
  return `${p.cls}|${p.level}|${barOf(app.game).join(',')}|${p.spells.length}|${activePosture(app.game) ?? ''}|${heroForm(app.game)}|${pickKey(app)}`;
};

/** The cells the bar shows now and the real slots free for a drop (the sweeps read the spells each frame). */
let view: BarView = { cells: [], free: [] };

/** The slots again when the bar, the spells known or the pick changed (a rank learned, a line placed, a slot picked up). */
export function renderBar(app: App): void {
  if (!document.getElementById('abar') || barKey === keyOf(app)) return;
  barKey = keyOf(app);
  looks = [];
  urgents = [];
  $('abar').innerHTML = slotsHTML(app, frameArt('actionBar'));
  renderRestCount(app);
}

/** Drops what is picked up (Escape, a second click on the same slot). */
export function dropPick(app: App): void {
  if (!app.ui.pick) return;
  app.ui.pick = null;
  renderBar(app);
}

/** A slot's flash: the hero used its spell. */
export function flashSlot(i: number): void {
  const e = document.getElementById(`cd${i}`)?.parentElement;
  if (!e || reduced()) return;
  e.animate([{ filter: 'brightness(2)' }, { filter: 'none' }], { duration: 260 });
}

/** Whether the slots' sweeps are the engine's now (set each frame), to reset them once the fight is over. */
let sweeping = false;

/**
 * The slots' cooldown sweeps, every frame: in a zone fight they are the hero unit's own cooldowns and global cooldown
 * (the engine's: a spell's own, its category's, the longer of them, and the global cooldown over it); out of a fight, none.
 */
export function barFrame(app: App): void {
  const g = app.game;
  // The bag's potion and hearthstone sweep with the bar's, from the same frame.
  bagCooldowns(app);
  // The live fight of a zone or of a dungeon's run: the hero's unit is the one named 'hero' in both.
  const f = liveFight(g);
  const hero = f?.units.get(HERO_ID);
  // The looks come first, before the early returns, so a slot never stays dimmed once the fight is over.
  barLooks(app, f && hero ? { f, hero } : null);
  barUrgent(app);
  // Out of a fight, the hero's own cast: a posture or a conjuring (the zone's cast phase), on the same bar. An instant one
  // (Life Tap: its hold is the global cooldown) shows no bar, as in the client: the whole bar sweeps with the cooldown instead.
  const z = g.mode === 'zone' ? g.zone : null;
  // A partner's gathering or demon is theirs: the bar is the hero's, so it stays hidden then.
  if (z && z.phase === 'cast' && z.cast && !z.cast.who && !(z.cast.gather && !z.cast.gather.who.me)) {
    // Classic's Tame Beast is no spell of the world: its bar reads « Apprivoiser <creature> » (castFrame) and drains, as a channel does.
    const spell = z.cast.why === 'tame' ? null : spellById(g.content, z.cast.spell);
    if (spell && isInstantFor(hero, spell)) {
      castFrame(app, null, 0, null);
      sweeping = true;
      const left = z.cast.ms > 0 ? Math.min(1, Math.max(0, 1 - z.t / z.cast.ms)) : 0;
      for (let i = 0; i < ROTATION_SLOTS; i++) setSweep(i, left);
      return;
    }
    castFrame(app, { spell, start: 0, until: z.cast.ms, channel: !spell }, z.t, z.cast);
  } else castFrame(app, f && hero ? hero.casting : null, f?.now ?? 0, f ?? null);
  if (!f || !hero) {
    if (!sweeping) return;
    sweeping = false;
    for (let i = 0; i < ROTATION_SLOTS; i++) setSweep(i, 0);
    return;
  }
  sweeping = true;
  const now = f.now;
  view.cells.forEach((c, i) => {
    const s = c.spell;
    const own = Math.max(hero.cds.get(s.id) ?? 0, s.category ? (hero.catCds.get(s.category) ?? 0) : 0);
    const total = cooldownOf(s, hero);
    const a = total > 0 ? Math.min(1, Math.max(0, own - now) / total) : 0;
    const gcd = s.gcdMs > 0 ? Math.min(1, Math.max(0, hero.gcdUntil - now) / s.gcdMs) : 0;
    setSweep(i, Math.max(a, gcd));
  });
}

/** The hero's last cast the bar showed, and the end that is held on screen after it (castEndOf): a flash (`done`) or a red « Interrompu » (`broken`). */
let shown: { cast: ShownCast; until: number; key: unknown } | null = null;
let ending: { kind: CastEnd; until: number } | null = null;
const END_HOLD_MS = { done: 250, broken: 500 } as const;
/** Until when (real time, ms) the bar flashes a step back: a hit delayed the cast or cut the channel. */
let pushedUntil = 0;
const PUSHED_MS = 200;

type ShownCast = { spell: SpellDef | null; until: number; start: number; full?: number; channel?: boolean };

/**
 * The cast bar: the hero's cast (its spell's French name, the fill from its start to its end), a channel drains instead of filling.
 * A hit's pushback steps the fill back with a short flash. When the cast goes away (`key`: the fight or the zone cast it ran in,
 * its clock `now`), the bar holds its end: full and flashing for 250 ms at its end, red and « Interrompu » for 500 ms when it was cut short.
 */
function castFrame(app: App, c: ShownCast | null, now: number, key: unknown = null): void {
  const el = document.getElementById('castbar');
  if (!el) return;
  if (!c || c.until <= c.start) {
    const last = shown;
    shown = null;
    if (last) {
      // The cast itself, not the end last shown: a channel a hit cut short ends between two frames, and that is no interrupt.
      const kind = castEndOf(last.cast, last.key === key && key !== null ? now : null);
      if (kind) ending = { kind, until: performance.now() + END_HOLD_MS[kind] };
    }
    if (ending && performance.now() < ending.until) {
      if (el.hidden) el.hidden = false;
      el.classList.remove('channel', 'pushed');
      el.classList.toggle('done', ending.kind === 'done');
      el.classList.toggle('broken', ending.kind === 'broken');
      $('castf').style.width = '100%';
      const t = $('castt');
      const text = ending.kind === 'broken' ? tr('Interrompu') : t.textContent;
      if (t.textContent !== text) t.textContent = text;
      return;
    }
    ending = null;
    el.classList.remove('done', 'broken', 'pushed');
    if (!el.hidden) el.hidden = true;
    return;
  }
  ending = null;
  // The sim moves the end of the very cast it is running: only a hit does.
  if (shown?.cast !== c) pushedUntil = 0;
  else if (c.until !== shown.until) pushedUntil = performance.now() + PUSHED_MS;
  shown = { cast: c, until: c.until, key };
  el.classList.remove('done', 'broken');
  if (el.hidden) el.hidden = false;
  el.classList.toggle('channel', !!c.channel);
  el.classList.toggle('pushed', performance.now() < pushedUntil);
  $('castf').style.width = `${(castProgress(c, now) * 100).toFixed(1)}%`;
  const tame = (key as { tame?: string } | null)?.tame;
  const name = c.spell ? spellName(app.game.content, c.spell) : tr`Apprivoiser ${tame ? (app.game.content.creatures[tame]?.name ?? '') : ''}`.trim();
  const t = $('castt');
  if (t.textContent !== name) t.textContent = name;
}

/** The hero as their frame reads them: the run's in a dungeon, else the zone group's first (typed as present; the bar still guards a missing one). */
export const heroMate = (g: App['game']): Mate => (g.mode === 'dungeon' ? g.run?.mates.find((m) => m.me) : undefined) ?? g.group[0];

/** The look each shown cell wears now ('' none), so a class is written only when it changes (cleared when the bar is rebuilt). */
let looks: SlotLook[] = [];

/**
 * Each cell's look, every frame: in a fight the hero unit's own block (power, points on the target, range, life, lock), out of
 * one what the hero holds against what the spell costs (no points for a finisher, rage down, mana low). Cooldowns and the
 * global cooldown are the sweeps', not a look. Written on change only; absent hero or mate: no look.
 */
function barLooks(app: App, live: { f: Fight; hero: Unit } | null): void {
  const g = app.game;
  let idle: IdlePower | null = null;
  if (!live) {
    const m = heroMate(g);
    if (m) idle = { ...app.view.power.of(g, m), mana: m.mana };
  }
  view.cells.forEach((c, i) => {
    const block = live ? fightBlock(live.hero, c.spell, live.f) : idle ? idleBlock(g, c.spell, idle) : null;
    const look = slotLook(block);
    if ((looks[i] ?? '') === look) return;
    const el = document.getElementById(`cd${i}`)?.parentElement;
    if (!el) return;
    el.classList.remove('oom', 'dim', 'far');
    if (look) el.classList.add(look);
    looks[i] = look;
  });
}

/** The cells that glow now (`.urgent`), by cell index, so a class is written only when it changes (cleared when the bar is rebuilt). */
let urgents: boolean[] = [];

/** The emergency lines that glow, as the sim's view says (empty out of a fight): `.urgent` on each one's cell, written on change only. */
function barUrgent(app: App): void {
  const glowing = new Set(emergencyView(app.game).filter((e) => e.glow).map((e) => e.line));
  view.cells.forEach((c, i) => {
    const on = glowing.has(c.line.line);
    if ((urgents[i] ?? false) === on) return;
    const el = document.getElementById(`cd${i}`)?.parentElement;
    if (!el) return;
    el.classList.toggle('urgent', on);
    urgents[i] = on;
  });
}

function setSweep(i: number, frac: number): void {
  sweepEl(document.getElementById(`cd${i}`), frac);
}

/** The food left, on the rest spell's slot (red at 0). */
export function renderRestCount(app: App): void {
  const el = document.getElementById('restCnt');
  if (!el) return;
  const n = app.game.player.supplies.food;
  el.textContent = String(n);
  el.classList.toggle('none', n === 0);
}

/** A slot's cooldown: a sweep round it, as the game's. */
export function abilityPress(i: number, ms: number): void {
  const e = document.getElementById(`cd${i}`);
  if (!e) return;
  e.style.transition = 'none';
  e.style.setProperty('--cd', '100%');
  void e.offsetHeight;
  e.style.transition = `--cd ${ms}ms linear`;
  e.style.setProperty('--cd', '0%');
}

/* ---------- XP bar ---------- */

export function renderXp(app: App): void {
  const p = app.game.player;
  $('xpb').style.width = `${p.xp * 100}%`;
  // As the genre writes it: the points in the level, out of what the level costs.
  $('xpt').textContent = p.level >= CONFIG.levels.max ? tr`Niveau ${p.level}` : tr`XP : ${thousands(xpPoints(p))} / ${thousands(xpToLevel(p.level))}`;
  // Kills and quests give Classic's XP, with no share: nothing to say on the bar.
  $('xpbar').title = '';
}

/* ---------- micro menu ---------- */

/** What a micro button is: a window of the game, or the Game Menu (Escape's). */
export type MicroId = WinId | 'menu';

/**
 * The micro menu's buttons, left to right as a recent client lays them out: the id, the French name, the key (empty: none). The
 * spellbook follows the character's; Recherche de groupe and Hauts faits keep their buttons beside Quêtes, Guilde and the map; the
 * Game Menu and Aide close the row.
 */
export const MICRO: Array<[id: MicroId, label: string, key: string]> = [
  ['wChar', tr('Personnage'), 'C'],
  ['wSpell', tr('Livre de sorts'), 'K'],
  ['wTalent', tr('Talents'), 'N'],
  ['wAch', tr('Hauts faits'), 'Y'],
  ['wQuest', tr('Quêtes'), 'L'],
  ['wGuild', tr('Guilde'), 'O'],
  ['wLfg', tr('Recherche de groupe'), 'I'],
  ['wMap', tr('Carte du monde'), 'M'],
  ['menu', tr('Menu du jeu'), tr('Échap')],
  ['wHelp', tr('Aide'), ''],
];

/** A micro button that opens a window. */
const isWindow = (id: MicroId): id is WinId => id !== 'menu';

/**
 * Every window with a key: the micro menu's (the spellbook on K, and on P too: app.ts), the bag strip's (B), the Aventure window's (the
 * outing bar's gear opens it, ui/outing.ts) and the Fabrication window's (the minimap's profession buttons open it on a craft).
 */
export const WINDOWS: Array<[id: WinId, label: string, key: string]> = [
  ...MICRO.flatMap(([id, label, key]): Array<[WinId, string, string]> => (isWindow(id) && key ? [[id, label, key]] : [])),
  ['wBag', tr('Sac'), 'B'],
  ['wAdv', tr('Aventure'), 'A'],
  ['wTrade', tr('Fabrication'), 'T'],
];

/**
 * The Talents button (not on the bar below the world's first talent level, ui/unlocks.ts): the free points as a gold number in
 * its corner while there are some (and none for a world without trees).
 */
function talentBadge(app: App): void {
  const b = document.querySelector<HTMLElement>('.mbtn[data-w="wTalent"]');
  if (!b) return;
  const g = app.game;
  const n = freePoints(g.content, g.player.level, g.player.talents);
  let d = b.querySelector<HTMLElement>('.mbadge');
  if (!n) {
    d?.remove();
    b.title = tr('Talents (N)');
    return;
  }
  if (!d) {
    d = document.createElement('b');
    d.className = 'mbadge';
    b.appendChild(d);
  }
  d.textContent = String(n);
  b.title = tr`Talents (N) : ${n} point${pl(n)} à dépenser`;
}

/** The micro menu's place on the bar (initMenuBar sets it) and the buttons drawn on it (null: none yet). */
let microLay: { panelW: number; barH: number } | null = null;
let microKey: string | null = null;
/** The buttons shown so far (null before the first draw, which shows every unlocked one), and those that appeared in play and were not opened yet: they glow. */
let revealed: Set<MicroId> | null = null;
/** The level the hero had before the absence this page caught up (null: none). */
let leftAt: number | null = null;
const freshMicro = new Set<MicroId>();

/** What a button says of itself when it appears, after its name. */
const REVEAL: Partial<Record<MicroId, string>> = {
  wTalent: tr('un point à placer à chaque niveau'),
  wAch: tr('ce que ton héros a accompli'),
  wLfg: tr('donjons et champs de bataille, à plusieurs'),
  wGuild: tr('ta guilde et ses membres'),
};

/** The buttons the hero has unlocked (ui/unlocks.ts). */
const unlocked = (app: App): typeof MICRO => MICRO.filter(([id]) => id === 'menu' || winShown(app.game, id, app.tips));

/**
 * The micro buttons that are there now, at the client's pitch from the left, the later ones closing ranks as the client's do.
 * One unlocked in play is not drawn until its turn comes (`revealNext`): they appear one at a time.
 */
export function renderMicro(app: App): void {
  if (!microLay) return;
  const can = unlocked(app);
  // What the hero has when the page starts is simply there, but for a window whose level came while the player was away: that one waits for its turn.
  revealed ??= new Set(can.filter(([id]) => app.tips.off || id === 'menu' || !gainedAway(app.game, id, leftAt)).map(([id]) => id));
  // A window opened (by its key, before its button appeared) needs no ceremony, and one opened glows no more.
  const open = app.ui.win;
  if (open && can.some(([id]) => id === open)) {
    revealed.add(open);
    freshMicro.delete(open);
  }
  const shown = can.filter(([id]) => revealed!.has(id));
  const key = shown.map(([id]) => (freshMicro.has(id) ? `${id}*` : id)).join('|');
  if (key === microKey) return;
  microKey = key;
  const { panelW, barH } = microLay;
  const panel = art('microBar');
  const w = art('micro:wChar').width * FRAME_K;
  const pitch = Math.min(w - FRAME_K, Math.floor((panelW - 2 * 3 - w) / (MICRO.length - 1)));
  let x = Math.floor((panelW - (w + pitch * (MICRO.length - 1))) / 2);
  let html = pic(panel, 0, barH - panel.height * FRAME_K);
  for (const m of shown) {
    html += microButton(app, m, x, barH);
    x += pitch;
  }
  const mi = $('micro');
  mi.innerHTML = html;
  for (const id of freshMicro) mi.querySelector(`[data-w="${id}"]`)?.classList.add('fresh');
}

/**
 * A button unlocked and not shown yet appears. `named`: the screen dims round it and one bubble says what it is, the game
 * held until « Compris » (then `named()`); it glows until its window opens (ui/app.ts spaces them: one at a time, at a
 * calm moment, away from a lesson). Null: it is simply there. False when none waits.
 */
export function revealNext(app: App, named: (() => void) | null): boolean {
  if (!microLay || !revealed) return false;
  // In the bar's order, but the guild last: at their level the finder (the first dungeon) is the one a hero has a use for at once.
  const waits = unlocked(app).filter(([id]) => !revealed!.has(id));
  const next = waits.find(([id]) => id !== 'wGuild') ?? waits[0];
  if (!next) return false;
  const [id, label, key] = next;
  revealed.add(id);
  if (named) freshMicro.add(id);
  renderMicro(app);
  const el = $('micro').querySelector(`[data-w="${id}"]`);
  // (A small bubble over the button, gone at the next click, went unseen by a tester: this one waits to be read.)
  const text = `*${label}*${key ? ` (${key})` : ''}${REVEAL[id] ? tr` : ${REVEAL[id]}.` : ''}`;
  if (named && !(el && playTour($('screen'), { title: tr('Nouveau'), steps: [{ lit: [() => el], text }] }, named))) named();
  return true;
}

/** Red dot on the bag when an upgrade is waiting in it. */
export function microDots(app: App): void {
  renderMicro(app);
  talentBadge(app);
  const b = document.querySelector('.bagpack');
  if (!b) return;
  const up = app.game.player.bag.some((it) => isUp(app.game, it));
  let d = b.querySelector('.dot');
  if (up && !d) {
    d = document.createElement('span');
    d.className = 'dot';
    b.appendChild(d);
  }
  if (!up && d) d.remove();
}

/* ---------- bag strip ---------- */

/** The bags the strip shows now, by id (cleared when the strip is laid out again). */
let stripKey = '';

/** The backpack button's free slots, as the client writes them under it: « (4) ». */
const freeText = (app: App): string => `(${Math.max(0, bagRoom(app.game) - app.game.player.bag.length)})`;

/**
 * The bag strip at the bar's right end: the client's strip of four bag wells and the backpack's larger one, each well with its empty
 * bag drawn in, the backpack's icon in the larger, a worn bag's icon over the empty bag of its well (the cells are ui/windows.ts's
 * bagSlotCell). It is the only place the bags worn show: the bag window, which opens right above it, has no bag bar of its own.
 * A click on any of them opens the bag window (B). Drawn again when the bags worn change.
 */
export function renderBagStrip(app: App): void {
  const el = document.getElementById('bagbar');
  if (!el) return;
  const key = app.game.player.bags.map((b) => b?.id ?? '-').join('|');
  if (key === stripKey && el.firstChild) {
    el.querySelector('.bagpack')?.classList.toggle('on', app.ui.bag);
    // The free slots, as the client counts them under the backpack: written when they change.
    const free = el.querySelector('.bfree');
    if (free && free.textContent !== freeText(app)) free.textContent = freeText(app);
    return;
  }
  stripKey = key;
  const f = frameArt('bagStrip');
  const k = FRAME_K;
  const cells = app.game.player.bags
    .map((_, j) => {
      const [x, y, w, h] = f.areas[`slot${j + 1}`];
      return bagSlotCell(app, j, 2, w * k, ` data-w="wBag" style="${at([x, y + stripTop / k, w, h])}"`);
    })
    .join('');
  const [px, py, pw, ph] = f.areas.pack;
  const pack = art('backpack');
  const icon = pic(pack, Math.round((pw * k - pack.width * k) / 2), Math.round((ph * k - pack.height * k) / 2));
  const bag = `<button class="mbtn bagpack${app.ui.bag ? ' on' : ''}" data-w="wBag" title="${tr`Sac à dos (B)`}" aria-label="${tr`Sac à dos`}" style="${at([px, py + stripTop / k, pw, ph])}">${icon}<span class="bfree">${freeText(app)}</span></button>`;
  el.innerHTML = pic(f, 0, stripTop) + cells + bag;
  hookTips(app, el);
  microDots(app);
}

/* ---------- the pieces, laid out ---------- */

/** A picture at a screen position (px), at its screen size. */
const pic = (a: Art, x: number, y: number, cls = ''): string =>
  `<img class="bpic${cls ? ` ${cls}` : ''}" src="${a.url}" alt="" style="left:${x}px;top:${y}px;width:${a.width * FRAME_K}px;height:${a.height * FRAME_K}px">`;

/** A picture in the middle of an area of another one. */
function picIn(a: Art, [x, y, w, h]: Rect): string {
  return pic(a, Math.round((x + (w - a.width) / 2) * FRAME_K), Math.round((y + (h - a.height) / 2) * FRAME_K));
}

/**
 * The 12 slots on the action bar's picture: the lines the hero can cast now, left to right (the wells 0 to n−1: each with its
 * priority number, top left, and its key, top right; `data-slot` is the line's real slot of the bar), then the empty wells (a
 * drop target for a real free slot while one is left, else none), the rest spell, an empty slot; the page arrows and the page
 * number. A click picks one up. The tooltips are ui/spell-tip.ts's (`data-spell`, `data-stip`).
 */
function slotsHTML(app: App, bar: Art): string {
  const A = bar.areas;
  view = barViewOf(app.game);
  const { cells, free } = view;
  const pick = app.ui.pick;
  const armed = !!pick && 'line' in pick;
  const glow = artImg(art('slotChecked'), 'bck') + artImg(art('slotHighlight'), 'bhl');
  const slots = KEYS.map((key, i) => {
    const r = A[`slot${i + 1}`];
    if (i < ROTATION_SLOTS) {
      const c = cells[i];
      if (c) {
        const picked = !!pick && 'slot' in pick && pick.slot === c.slot;
        const cls = `slot rot${picked ? ' picked' : ''}${armed ? ' armed' : ''}`;
        return `<div class="${cls}" data-slot="${c.slot}" data-spell="${esc(c.line.line)}" tabindex="0" style="${at(r)}"><img class="px" src="${spellIcon(c.spell)}" alt=""><i class="cd" id="cd${i}"></i><span class="k">${key}</span><i class="pri">${i + 1}</i>${glow}</div>`;
      }
      const target = free[i - cells.length];
      const cls = `slot rot empty${armed ? ' armed' : ''}`;
      const drop = target === undefined ? '' : ` data-slot="${target}"`;
      const stip = target === undefined ? tr('Barre pleine : glisse un sort hors de la barre pour la vider.') : tr('Emplacement libre : glisse un sort du livre (K) ici, ou clique un sort puis cet emplacement.');
      return `<div class="${cls}"${drop} data-stip="${esc(stip)}" style="${at(r)}"><i class="cd" id="cd${i}"></i><span class="k">${key}</span>${glow}</div>`;
    }
    if (i === REST_SLOT) {
      const a = app.game.content.restAbility;
      return `<div class="slot" title="${esc(tr`${a.name} : ${a.desc}`)}" style="${at(r)}"><img class="px" src="${restIcon()}" alt=""><i class="cd" id="cd${i}"></i><span class="k">${key}</span>${restCount(i)}</div>`;
    }
    return `<div class="slot" style="${at(r)}"><span class="k">${key}</span></div>`;
  }).join('');
  const page = picIn(art('pageUp'), A.pageUp) + picIn(art('pageDown'), A.pageDown) + `<span class="pg" style="${at(A.page)}">1</span>`;
  return pic(bar, 0, 0) + slots + page;
}

/**
 * The bar's clicks: a left click picks a slot up (it glows), a second one on another slot swaps the two, on the same one
 * drops it; with a spellbook line picked (« Placer ») it puts the line there; a right click empties a slot.
 */
function bindBar(app: App): void {
  const ab = $('abar');
  const slotOf = (e: Event): number => {
    const n = (e.target as Element).closest<HTMLElement>('[data-slot]')?.dataset.slot;
    return n === undefined ? -1 : Number(n);
  };
  ab.addEventListener('click', (e) => {
    const i = slotOf(e);
    if (i < 0) return;
    const pick = app.ui.pick;
    // In a fight, a plain click on an emergency line casts it now (it does not pick the slot up).
    const cell = view.cells.find((c) => c.slot === i);
    if (!pick && cell && liveFight(app.game) && emergencyView(app.game).some((x) => x.line === cell.line.line)) {
      app.send({ type: 'emergency', line: cell.line.line });
      return;
    }
    if (!pick) {
      if (view.cells.some((c) => c.slot === i)) {
        app.ui.pick = { slot: i };
        renderBar(app);
      }
      return;
    }
    app.ui.pick = null;
    if ('line' in pick) app.send({ type: 'placeSpell', line: pick.line, slot: i });
    else if (pick.slot !== i) app.send({ type: 'swapSlots', a: pick.slot, b: i });
    renderBar(app);
  });
  ab.addEventListener('contextmenu', (e) => {
    const i = slotOf(e);
    if (i < 0) return;
    e.preventDefault();
    app.ui.pick = null;
    app.send({ type: 'removeSlot', slot: i });
    renderBar(app);
  });
}

/** One micro menu button: its picture, with the hero's face in the character one and the free talent points' count on Talents. */
function microButton(app: App, [id, label, key]: (typeof MICRO)[number], x: number, barH: number): string {
  const a = art(`micro:${id}`);
  const w = a.width * FRAME_K;
  const h = a.height * FRAME_K;
  const p = app.game.player;
  const face = a.areas.portrait ? `<img class="mpor" src="${heroFace(app.game.content, p)}" alt="" style="${at(a.areas.portrait)}">` : '';
  const what = `title="${key ? `${label} (${key})` : label}" ${id === 'menu' ? 'data-menu="1"' : `data-w="${id}"`}`;
  return `<button class="mbtn" ${what} aria-label="${label}" style="left:${x}px;top:${Math.round((barH - h) / 2)}px;width:${w}px;height:${h}px">${pic(a, 0, 0)}${face}</button>`;
}

/**
 * The main menu bar: the action bar, the micro menu's panel and the bag strip side by side at the bottom, centred, the XP bar on
 * top of all three, the faction's creature at each end (the Horde's when the faction has none). What sits above it (the chat,
 * the loot rolls, the bag, the speed buttons) reads its height (chatFloor, --hud-bottom); the outing bar, the XP
 * bar's right end and width (--xp-right, --xp-w).
 */
export function initMenuBar(app: App, left: number | null = null): void {
  leftAt = left;
  const bar = frameArt('actionBar');
  const panel = art('microBar');
  const strip = frameArt('bagStrip');
  const xp = frameArt('xpBar');
  const k = FRAME_K;
  const barW = bar.width * k;
  const barH = bar.height * k;
  const stripW = strip.width * k;
  // The panel runs under the micro buttons and the bag strip: the buttons share its left part, the strip lies on the rest.
  const panelAll = panel.width * k;
  const panelW = panelAll - stripW;
  const xpW = xp.width * k;
  const xpH = xp.height * k;
  const width = barW + panelW + stripW;
  const height = barH + xpH;
  barTop = screenH() - height;
  barWidth = width;

  const bb = $('bbar');
  // Centred by CSS, so it follows the screen's width.
  bb.style.cssText = `left:50%;margin-left:-${Math.floor(width / 2)}px;top:${barTop}px;width:${width}px;height:${height}px`;

  const xpEl = $('xpbar');
  xpEl.style.cssText = `left:${Math.round((width - xpW) / 2)}px;top:0;width:${xpW}px;height:${xpH}px`;
  xpEl.innerHTML = `<div class="xpf" style="${at(xp.areas.fill)}"><i id="xpb"></i></div>${pic(xp, 0, 0)}<span id="xpt"></span>`;

  const ab = $('abar');
  ab.style.cssText = `left:0;top:${xpH}px;width:${barW}px;height:${barH}px`;
  ab.innerHTML = slotsHTML(app, bar);
  barKey = keyOf(app);
  bindBar(app);
  bindSpellDrag(app);

  // The micro buttons across the panel, centred, each over the dark margin of the one before (by a frame pixel at most, the
  // client's own pitch; a pixel more when the panel is that tight).
  const mi = $('micro');
  mi.style.cssText = `left:${barW}px;top:${xpH}px;width:${panelAll}px;height:${barH}px`;
  microLay = { panelW, barH };
  microKey = null;
  renderMicro(app);

  // The bag strip, at the bar's right end (renderBagStrip fills it).
  stripTop = barH - strip.height * k;
  stripKey = '';
  $('bagbar').style.cssText = `left:${barW + panelW}px;top:${xpH}px;width:${stripW}px;height:${barH}px`;
  renderBagStrip(app);

  // The gryphons look inward from the bar's ends, in front of it: the chest against the action bar's end, the head whole over the
  // XP bar's end (the picture is as tall as both bars); the one on the right is mirrored. Classic's gryphon, for both sides as
  // in 1.12 (the Horde's wyvern came with Cataclysm: the client has none).
  const cap = art('endcap');
  const cw = cap.width * k;
  const top = height - cap.height * k;
  bb.insertAdjacentHTML('beforeend', pic(cap, 0, top, 'endcap') + pic(cap, 0, top, 'endcap r'));
  // They overlap the bar's end by CAP_OVERLAP; a screen too narrow for the rest of them clips the tip of the tail, never the head.
  const placeCaps = (): void => {
    const cx = CAP_OVERLAP - cw;
    const [l, r] = bb.querySelectorAll<HTMLElement>('.endcap');
    l.style.left = `${cx}px`;
    r.style.left = `${width - cx - cw}px`;
  };
  placeCaps();
  if (!capsHooked) {
    capsHooked = true;
    onScreenResize(() => capsPlace());
  }
  capsPlace = placeCaps;
  // The cast bar sits over the action bar, centred (its fill and name follow the hero's cast: barFrame).
  const cb = frameArt('castingBar');
  const cbEl = $('castbar');
  cbEl.style.cssText = `width:${cb.width * k}px;height:${cb.height * k}px;margin-left:-${Math.round((cb.width * k) / 2)}px`;
  cbEl.innerHTML = `<div class="cfill" style="${at(cb.areas.fill)}"><i id="castf"></i></div>${pic(cb, 0, 0)}<span class="ct" id="castt" style="left:0;top:0;width:100%;height:100%"></span>`;
  const s = $('screen').style;
  s.setProperty('--hud-bottom', `${height}px`);
  // The outing bar sits over the XP bar's right half.
  s.setProperty('--xp-right', `calc(var(--sw) / 2 - ${width / 2 - Math.floor(width / 2) + xpW / 2}px)`);
  s.setProperty('--xp-w', `${xpW}px`);
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  capsPlace = () => undefined;
  capsHooked = false;
  barTop = 0;
  barWidth = 0;
  stripTop = 0;
  stanceH = 0;
  chatGivesWay = false;
  barKey = '';
  view = { cells: [], free: [] };
  sweeping = false;
  looks = [];
  stripKey = '';
  microLay = null;
  microKey = null;
  revealed = null;
  leftAt = null;
  freshMicro.clear();
});
