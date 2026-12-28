import { pl, tr } from '../i18n/index.ts';
import { classIcon, crest, im, uiIconHeight, uiIcon, uiIconSide, type Art } from '../assets/index.ts';
import type { Rect } from '../assets/types.ts';
import { classColor } from '../content/index.ts';
import type { Game } from '../sim/game.ts';
import type { Content, PowerKind, QuestGoalKind } from '../content/types.ts';
import { className } from '../sim/hero.ts';
import { conOf, type Con } from '../sim/levels.ts';
import { CONFIG } from '../sim/config.ts';
import { claimPhrase, insightStage, masteryBand, masteryOf, masteryRange, pvpMasteryOf, type InsightStage, type MasteryKind } from '../sim/mastery.ts';
import { repRank, type RepRank, type RepRankId } from '../sim/rep.ts';
import { nextRank, rankProgress, reputationRank, type FactionRankId } from '../sim/reputation.ts';
import { broken, durOf, durPoints, hasDurability } from '../sim/scale.ts';
import { coinParts, money, thousands, type Seg, type Tone } from '../sim/text.ts';
import type { ClassId, Gender, Item, Quality, Role, SlotKey, Trait } from '../sim/types.ts';

/* DOM, formatting and label helpers shared by the views. */

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Screen pixels per pixel of the client's pictures (frames, unit frames, main menu bar), like the rest of the pixel art. */
export const FRAME_K = 3;
/** An area of a client picture, as a CSS position and size on screen (`k` screen pixels per pixel). */
/** The most a paper doll's model area zooms a character (a small one, at this zoom, is as big as the scenes' close-ups). */
const MODEL_ZOOM = 5;
/** What the model area's own padding and gaps take, in screen pixels, across and down. */
const MODEL_PAD: readonly [number, number] = [12, 10];

/**
 * A character in a paper doll's model area, at the biggest whole zoom (so the pixels stay square) that fits it with `reserve`
 * screen pixels left under them for the text below. The sheets' sizes vary: a tauren is 38 pixels tall, a gnome 16.
 */
export function modelSprite(c: HTMLCanvasElement, area: Rect, reserve = 0): string {
  const w = area[2] * FRAME_K - MODEL_PAD[0];
  const h = area[3] * FRAME_K - MODEL_PAD[1] - reserve;
  const k = Math.max(1, Math.min(MODEL_ZOOM, Math.floor(Math.min(w / c.width, h / c.height))));
  return `<img class="csprite" src="${c.toDataURL()}" alt="" style="width:${c.width * k}px;height:${c.height * k}px">`;
}

export const at = ([x, y, w, h]: Rect, k = FRAME_K): string => `left:${x * k}px;top:${y * k}px;width:${w * k}px;height:${h * k}px`;
/** The client fills a unit's name bar with the colour of its reaction to the player: a hostile monster or enemy player gets red, a partner or a pet gets no bar at all (plain text over the frame, the owner, 2026-12-15). `self` is the hero's own plate: dark and translucent, a departure from the client asked for by the owner (2026-11-29). */
export type Reaction = 'hostile' | 'self';
/** The name bar's fill by reaction: the target's red, the client's `UnitSelectionColor` blue (0, 0, 1) at the same darkness (red and blue channels swapped) for a partner or a pet, and the hero's own dark translucent black. */
export const NAME_BAR: Record<Reaction, string> = { hostile: '#9c1c14', self: 'rgba(0,0,0,.55)' };
/** A unit frame's name bar, a filled box behind the name in the colour of its reaction (hostile: red; partner or pet: blue; the hero's own: dark translucent). Put it before the portrait and the frame picture so it sits under them. */
export const nameBar = (reaction: Reaction, area: Rect, k = FRAME_K): string => `<i class="tnb" style="${at(area, k)};background:${NAME_BAR[reaction]}"></i>`;
/** A client picture at its screen size, over what it frames (`k` screen pixels per pixel: the bags' frames shrink when the screen is full). */
export const frameImg = (f: Art, k = FRAME_K): string => `<img class="ufr" src="${f.url}" alt="" style="width:${f.width * k}px;height:${f.height * k}px">`;
/** A client picture at its screen size. */
export const artImg = (a: Art, cls = '', style = '', k = FRAME_K): string =>
  `<img${cls ? ` class="${cls}"` : ''}${style ? ` style="${style}"` : ''} src="${a.url}" alt="" width="${a.width * k}" height="${a.height * k}">`;
/** Where a picture sits, centred on an area (pixels of the frame), as CSS. */
export const centred = (a: Art, [x, y, w, h]: Rect, k = FRAME_K): string =>
  `left:${Math.round((x + (w - a.width) / 2) * k)}px;top:${Math.round((y + (h - a.height) / 2) * k)}px`;

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]);

export const TONE: Record<Tone, string> = {
  gold: '#ffd36b', red: '#ff7a6e', dim: '#a8b0c8', party: '#8fb4ff', guild: '#5fd97a',
  green: '#4cc75a', orange: '#e6a23c', faint: '#858ca3', roll: '#cfd6e6',
};

export const QC: Record<Quality, string> = { white: '#e8e8e8', gray: '#9d9d9d', green: '#2fe04a', blue: '#4a95ff', purple: '#b45cff' };

/** A class's round medallion, ringed in its color: the client's class icon. */
export const classMedal = (content: Content, cls: ClassId, gender: Gender, size: number): string =>
  `<span class="cmd" style="width:${size}px;height:${size}px;border-color:${classColor(content, cls)}" title="${esc(className(content, cls, gender))}"><img src="${classIcon(cls)}" alt=""></span>`;

/** « Durabilité 87 / 100 », the points left over the item's own maximum, as the genre's tooltips write it. */
export const durText = (it: Item): string => tr`Durabilité ${durPoints(it)} / ${it.maxDur ?? 0}`;

/** A slot's class for its item's wear: ` broken`, ` worn` (under CONFIG.repair.warnBelow) or '' (main.css tints them red). */
export const wearCls = (it: Item | undefined): string =>
  !it || !hasDurability(it) ? '' : broken(it) ? ' worn broken' : durOf(it) < CONFIG.repair.warnBelow ? ' worn' : '';

/** How many items the links remember. A chat line lives for at most 300 lines, far fewer new items than this. */
const MAX_LINKS = 4000;
const LINKS = new Map<number, Item>();
const LINK_IDS = new WeakMap<Item, number>();
let nextLink = 1;

/**
 * The attribute that makes an element a link to its item: a click opens the item's card (ui/item-card.ts). Views are
 * strings, so the item stays here under a number: one per item, however many times it is drawn. No item (a conjured
 * supply's), no link.
 */
export function linkAttr(it: Item | undefined): string {
  if (!it) return '';
  let id = LINK_IDS.get(it);
  if (id === undefined) {
    id = nextLink++;
    LINKS.set(id, it);
    LINK_IDS.set(it, id);
    if (LINKS.size > MAX_LINKS) {
      const [oldest, old] = LINKS.entries().next().value as [number, Item];
      LINKS.delete(oldest);
      LINK_IDS.delete(old);
    }
  }
  return ` data-il="${id}"`;
}

/** The item behind a link's `data-il`. */
export const linkedItem = (id: string | undefined): Item | undefined => LINKS.get(Number(id));

export const link = (it: Item): string => `<span${linkAttr(it)} style="color:${QC[it.quality]}">[${esc(it.name)}]</span>`;

const COINS = ['gold', 'silver', 'copper'] as const;

/**
 * Copper as WoW's money frame shows it: each amount before its coin, gold first, the zero coins left out.
 * `all` keeps every coin under the biggest one, zeros too (the bag's money).
 */
export function coins(copper: number, all = false): string {
  const parts = coinParts(copper);
  const top = parts.findIndex((n) => n > 0);
  const shown = parts.map((n, i) => (top < 0 ? i === 2 : all ? i >= top : n > 0));
  const html = parts.map((n, i) => (shown[i] ? `<span>${n}${im(COINS[i], 12)}</span>` : '')).join('');
  return `<span class="money" role="img" aria-label="${money(copper)}">${html}</span>`;
}

/** The whole multiple of a UI icon's pixels closest to `px`: a drawn 7×7 and a client 14-px icon both come out at 14. */
export const wholeSide = (id: string, px: number): number => {
  const s = uiIconSide(id);
  return Math.max(1, Math.round(px / s)) * s;
};
/** A UI icon at that size. */
export const imWhole = (id: string, px: number, cls = ''): string => im(id, wholeSide(id, px), cls);

/** A UI icon `h` screen pixels tall, its width following (an icon that is not square: a lock, an arrow, a dragon). */
export const imTall = (id: string, h: number, cls = ''): string =>
  `<img class="px ${cls}" src="${uiIcon(id)}" width="${Math.round((h * uiIconSide(id)) / uiIconHeight(id))}" height="${h}" alt="">`;
/** A UI icon at its own size, `k` screen pixels a pixel (whole, so none of its pixels is wider than another). */
export const imPx = (id: string, k = 1, cls = ''): string => imTall(id, uiIconHeight(id) * k, cls);

/** A faction's PvP emblem (the client's: the Horde's is square, the Alliance's taller) at `h` screen pixels tall, its width following. */
export const pvpIcon = (side: string, h: number, cls = ''): string => imTall(side === 'horde' ? 'pvpHorde' : 'pvpAlliance', h, cls);

/** The game's checkbox, ticked when `on` (its pictures: ui/skin.ts, main.css). */
export const cbx = (on: boolean): string => `<span class="cbx${on ? ' on' : ''}"></span>`;

/** The bag's money, kept current by renderHUD while the bag is open. */
export const bagMoney = (copper: number): string => `<span id="bagMoney" data-c="${copper}">${coins(copper, true)}</span>`;

/** Difficulty colors of a monster or zone level against the hero's. */
export const CON_COLOR: Record<Con, string> = { gray: '#9d9d9d', green: '#4cc75a', yellow: '#ffd36b', orange: '#ff8a3a', red: '#ff4a3a' };

/** A level, in its difficulty color for the hero. */
export const conLevel = (hero: number, level: number): string => `<b style="color:${CON_COLOR[conOf(hero, level)]}">${level}</b>`;

/**
 * A gear score against the recommended one: red when `under` (by default under CONFIG.gear.short, 70 %, of it), gold
 * once reached. The world map passes levels.ts underGeared, which leaves the zones up to level 20 out of the red.
 */
export const gsColor = (gs: number, rec: number, under = gs < CONFIG.gear.short * rec): string => (under ? '#ff7a6e' : gs >= rec ? '#ffd36b' : '#cfd6e6');

export const segsHtml = (segs: readonly Seg[]): string => segs.map((s) => (typeof s === 'string' ? esc(s) : link(s.item))).join('');

export const RL: Record<Role, { n: string; ic: string; off: string; c: string }> = {
  tank: { n: tr('Tank'), ic: 'tank', off: 'tankOff', c: '#4a95ff' },
  heal: { n: tr('Soins'), ic: 'heal', off: 'healOff', c: '#4cc75a' },
  dps: { n: 'DPS', ic: 'dps', off: 'dpsOff', c: '#ff8a5a' },
};

/** What a zone partner brings, by role (invitation popup). */
export const ROLE_BENEFIT: Record<Role, string> = {
  tank: tr('encaisse les coups, permet de pull 2 monstres et rend les quêtes élites sûres'),
  heal: tr('soigne : beaucoup moins de pauses pour manger et boire'),
  dps: tr('tue plus vite : les combats s’enchaînent'),
};

export const SLOT_LABEL: Record<SlotKey, string> = {
  head: tr('Tête'), neck: tr('Cou'), shoulders: tr('Épaules'), back: tr('Dos'), chest: tr('Torse'), wrist: tr('Poignets'), hands: tr('Mains'),
  waist: tr('Taille'), legs: tr('Jambes'), feet: tr('Pieds'), ring: tr('Doigt'), ring2: tr('Doigt'), trinket: tr('Bijou'), trinket2: tr('Bijou'),
  weapon: tr('Main droite'), offhand: tr('Main gauche'), ranged: tr('À distance'),
  shirt: tr('Chemise'), tabard: tr('Tabard'),
};

/** The slot line of a tooltip: the grip for weapons, the slot otherwise. */
export function slotLine(it: Item): string {
  if (!it.slot) return '';
  if (it.slot === 'weapon' || (it.slot === 'offhand' && it.hand === 'off')) {
    return { one: tr('Une main'), two: tr('Deux mains'), main: tr('Main droite'), off: tr('Main gauche') }[it.hand ?? 'one'];
  }
  return it.slot === 'offhand' && it.kind !== 'shield' ? tr('Tenu en main gauche') : SLOT_LABEL[it.slot];
}

/** Each reputation rank's color (the ranks themselves are rep.ts's, from CONFIG.rep). */
export const RANK_COLOR: Record<RepRankId, string> = { ninja: '#e0564a', douteux: '#e6a23c', correct: '#a8b0c8', fiable: '#4cc75a', exemplaire: '#4a95ff' };

/** Reputation rank as the views show it: [its lowest reputation, its name, its color] (rep.ts repRank). */
export const tier = (rep: number): [number, string, string] => {
  const r = repRank(rep);
  return [r.min, r.name, RANK_COLOR[r.id]];
};

const pcOf = (k: number): number => Math.round(Math.abs(1 - k) * 100);

/**
 * What a reputation rank brings, in short lines (CONFIG.rep's numbers): its rolls, its prices, the strangers' Needs,
 * the incidents and the group's patience. A middling rank, nothing.
 */
export function rankPerks(r: RepRank): string[] {
  const out: string[] = [];
  const N = CONFIG.loot.npc.needIfUsable;
  if (r.roll) out.push(tr`+${r.roll} à tes jets de Besoin et de Cupidité face à un inconnu`);
  if (r.price !== 1) out.push(tr`Tous les prix de la ville ${r.price < 1 ? '−' : '+'}${pcOf(r.price)} % (provisions, réparations, sacs, montures, entraînements, charte)`);
  if (r.needK !== 1) out.push(tr`Les inconnus te laissent plus souvent l’objet quand tu fais Besoin (${Math.round(N * r.needK * 100)} % de Besoin au lieu de ${Math.round(N * 100)} %)`);
  if (r.needIfUsable !== null) out.push(tr`Les inconnus font Besoin sur ${Math.round(r.needIfUsable * 100)} % de ce qu’ils peuvent porter (${Math.round(N * 100)} % d’habitude)`);
  if (r.incidents) out.push(tr`${r.incidents > 1 ? tr`${r.incidents} incidents` : tr('Un incident')} de plus possible${pl(r.incidents)} par donjon`);
  if (r.patience !== null) out.push(tr`Le groupe commence à ${r.patience} de patience`);
  return out.length ? out : [tr('Rien de particulier : ni faveur, ni méfiance')];
}

/** The reputation's tooltip: the rank, the value, its perks, and how it moves (the decay toward CONFIG.rep.restAt). */
export function rankTip(rep: number): string {
  const r = repRank(rep);
  return (
    `<div style="color:${RANK_COLOR[r.id]};font-weight:700">${tr`Réputation : ${r.name} (${Math.round(rep)})`}</div>` +
    rankPerks(r).map((l) => `<div>${l}</div>`).join('') +
    `<div style="color:var(--muted)">${tr`Elle revient doucement vers ${CONFIG.rep.restAt} avec le temps (${CONFIG.rep.decayPerHour} par heure de jeu) : on garde son rang par sa conduite.`}</div>`
  );
}

export const plural = (n: number, word: string): string => `${n} ${word}${pl(n)}`;

/** Each power's bar, as the genre colors them: mana blue, rage red, energy yellow. */
export const POWER_COLOR: Record<PowerKind, string> = { mana: '#4a7fe0', rage: '#d8302c', energy: '#e3c62e', focus: '#d98a3a' };

/** Each power's name, as the French client writes it. */
export const POWER_NAME: Record<PowerKind, string> = { mana: tr('Mana'), rage: tr('Rage'), energy: tr('Énergie'), focus: tr('Focalisation') };

/** How rage and energy come and go (render/power.ts), for the tooltips. */
export const POWER_HOW: Record<Exclude<PowerKind, 'mana'>, string> = {
  rage: tr('La rage part de 0 : elle monte avec les coups que tu donnes et que tu reçois, une frappe spéciale en coûte 15, et elle retombe hors combat.'),
  energy: tr('L’énergie remonte par paliers de 20, jusqu’à 100 ; une attaque spéciale en coûte 45.'),
  focus: tr('La focalisation de la bête remonte de 12 toutes les 2 s, jusqu’à 100 ; Grondement en coûte 15.'),
};

/** Each zone faction rank's color, as the genre's reputation bars show them (yellow at Neutre, greens above, Exalté's teal). */
export const FACTION_COLOR: Record<FactionRankId, string> = { neutre: '#e6c84a', amical: '#8ad06a', honore: '#4cc75a', revere: '#38b86e', exalte: '#3fd8c8' };

/** « Honoré 12 340 / 21 000 » (« Exalté 42 999 » at the top): a faction's rank and the points toward the next. */
export function standingText(points: number): string {
  const r = reputationRank(points);
  const next = nextRank(points);
  return `${r.name} ${thousands(points)}${next ? ` / ${thousands(next.min)}` : ''}`;
}

/** The rank's progress as a thin bar in its color. */
export const repBar = (points: number, cls = ''): string =>
  `<div class="bar repbar${cls ? ` ${cls}` : ''}"><i style="width:${Math.round(rankProgress(points) * 100)}%;background:${FACTION_COLOR[reputationRank(points).id]}"></i></div>`;

/** A faction's crest: the client's for a side (alliance, horde), else the drawn tabard (the zones' factions have none). */
export const factionCrest = (id: string, size = 14): string => {
  const c = crest(id);
  return c ? `<img class="px" src="${c}" width="${size}" height="${size}" alt="">` : im('tabard', size);
};

/** First letter upper case. */
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A resource node's pin on the outing bar, by its profession: the client's world-quest glyphs (ui-spec.ts roadVein, roadHerb). */
export const NODE_PIN = { mining: { n: tr('Filon'), ic: 'roadVein' }, herbalism: { n: tr('Plante'), ic: 'roadHerb' } } as const;

/** Quest objectives, by kind of goal (a quest with none is a `talk`): their name and their icon on the outing bar, the tracker and the quests window. */
export const OBJ: Record<QuestGoalKind | 'talk', { n: string; ic: string }> = {
  kill: { n: tr('Chasse'), ic: 'objPack' },
  loot: { n: tr('Collecte'), ic: 'objCollect' },
  gather: { n: tr('Cueillette'), ic: 'objGather' },
  use: { n: tr('Usage'), ic: 'objUse' },
  bring: { n: tr('Livraison'), ic: 'objBring' },
  explore: { n: tr('Exploration'), ic: 'objExplore' },
  escort: { n: tr('Escorte'), ic: 'objEscort' },
  standing: { n: tr('Réputation'), ic: 'townEmissary' },
  talk: { n: tr('Parole'), ic: 'objTalk' },
};

/** The kind of a plan for its icon and name: its first goal that is not an item given, else the delivery (or the talk). */
export const objOf = (p: { goals: ReadonlyArray<{ kind: QuestGoalKind }> }): { n: string; ic: string } => OBJ[p.goals.find((x) => x.kind !== 'bring')?.kind ?? (p.goals.length ? 'bring' : 'talk')];

/** What the mastery is, for the tooltips of its column and rows (guild, character sheet, inspect). */
export const MASTERY_TIP = tr('Maîtrise JcE : comment ils jouent en donjon et en raid, de 0 à 100. Elle monte avec les boss combattus et à l’entraînement.');

/** The same for the JcJ one: how they play against other players. */
export const MASTERY_PVP_TIP = tr('Maîtrise JcJ : comment ils jouent contre d’autres joueurs, de 0 à 100. Elle monte avec les combats JcJ et à l’entraînement.');

/** The word of a person's mind (sim/mastery.ts masteryMind), as a line of the tags' block. */
export function mindLine(mind: 'pve' | 'pvp' | 'hybrid'): string {
  return mind === 'hybrid' ? tr('hybride — bon en JcE comme en JcJ') : mind === 'pvp' ? tr('JcJ — joue mieux contre les joueurs que contre les monstres') : tr('JcE — joue mieux contre les monstres que contre les joueurs');
}

/** A contact's mastery in a word, once a boss was fought together (« débutant » … « excellent »). */
export const masteryWord = (v: number): string => MASTERY_WORDS[masteryBand(v)];
const MASTERY_WORDS = [tr('débutant'), tr('moyen'), tr('correct'), tr('bon'), 'excellent'] as const;

/** Where the bands begin (CONFIG.mastery.bands, from 0): what a stage that shows only the word sorts by. */
const BAND_FLOOR = [0, ...CONFIG.mastery.bands];

/** What the hero may read of a person's mastery, stage by stage (never the true value before the evaluation reached 100). */
export interface MasteryShown {
  stage: InsightStage;
  /** The list cell: `?`, the word (also at the range stage) or the number. */
  cell: string;
  /** The pane's value: `?`, the word, « bon · 66–81 » or the number. */
  text: string;
  /** The number, only once known (its bar in the pane). */
  value: number | null;
  /** The order of a sort by mastery: the value when known, else the shown word's band; null when nothing is shown (always last). */
  sort: number | null;
}

/**
 * The one place a person's mastery reaches the screen, for everyone but the hero: `insight` is how much the hero knows of them
 * (a member's own; 0 for a contact, an applicant or a stranger). `mastery` is the saved one, else from the name.
 */
export function masteryShown(person: { name: string; traits: readonly Trait[]; mastery?: number; pvpMastery?: number }, insight: number, kind: MasteryKind = 'pve'): MasteryShown {
  const stage = insightStage(insight);
  if (stage === 'unknown') return { stage, cell: '?', text: '?', value: null, sort: null };
  const v = kind === 'pvp' ? person.pvpMastery ?? pvpMasteryOf(person.name) : person.mastery ?? masteryOf(person.name, person.traits);
  const word = masteryWord(v);
  if (stage === 'known') return { stage, cell: String(Math.round(v)), text: String(Math.round(v)), value: v, sort: v };
  const [lo, hi] = masteryRange(person.name, v, kind);
  return { stage, cell: word, text: stage === 'range' ? `${word} · ${lo}–${hi}` : word, value: null, sort: BAND_FLOOR[masteryBand(v)] };
}

/** The evaluation's colour (a teal, told apart from training's violet and the busy dot's blue); `guild.css`'s `.gev` and `.gevb>i` hold the same literal. */
export const EVAL_COLOR = '#5fd1c4';

/**
 * A guild member's evaluation as the roster shows it: the floored `insight` %, only while it runs (`audit` on and not yet known).
 * It takes no mastery, so it cannot leak one.
 */
export function evalCue(m: { audit?: boolean; insight?: number }): { pct: number; tip: string } | null {
  const insight = m.insight ?? 0;
  if (!m.audit || insight >= 100) return null;
  const pct = Math.floor(insight);
  return { pct, tip: tr`Évaluation : ${pct} %` };
}

/** The hollow ring after a member's name while they are under evaluation (empty otherwise). */
export function evalMark(m: { audit?: boolean; insight?: number }): string {
  const c = evalCue(m);
  return c ? `<span class="gev" title="${esc(tr`En évaluation : ${c.pct} %`)}"></span>` : '';
}

/** The thin progress bar of a member under evaluation (empty otherwise). */
export function evalBar(m: { audit?: boolean; insight?: number }): string {
  const c = evalCue(m);
  return c ? `<span class="gevb" title="${esc(c.tip)}"><i style="width:${c.pct}%"></i></span>` : '';
}

/** « Dit de lui-même : « … » » (the phrase they say of themselves, by their gender): the claim of a contact, an applicant or an unknown member. */
export function claimLine(g: Game, person: { name: string; traits: readonly Trait[]; mastery?: number; gender: Gender }): string {
  const v = person.mastery ?? masteryOf(person.name, person.traits);
  return tr`Dit ${person.gender === 'f' ? tr('d’elle') : tr('de lui')}-même : « ${claimPhrase(g.content, person.name, person.traits, v)} »`;
}

/** A ceiling in words, « bon » (a rank's `mastery`, 100 being « excellent »). */
export const ceilingWord = (mastery: number): string => masteryWord(mastery);
