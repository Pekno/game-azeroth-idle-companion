import { lang, percent, pl, tr } from '../i18n/index.ts';
import type { Game } from '../sim/game.ts';
import { CONFIG } from '../sim/config.ts';
import { bgQueueBlock, guildCandidates } from '../sim/bg/queue.ts';
import { bracketFor } from '../sim/bg/roster.ts';
import { RULES } from '../sim/bg/rules.ts';
import { fmtT } from '../sim/text.ts';
import { hourText, signCount } from '../sim/calendar.ts';
import { nightEvent, nightOn } from '../sim/bg/night.ts';
import { matchView } from '../sim/bg/engine.ts';
import type { SimEvent } from '../sim/events.ts';
import type { BattlegroundDef, PvpSide } from '../content/types.ts';
import type { MatchView } from '../sim/bg/types.ts';

/*
 * The texts of the battlegrounds' windows, as pure functions of the game (no DOM), so each has a unit test (tests/unit/bg-ui.test.ts).
 */

/** A row of the finder's « Champs de bataille » tab. */
export interface BgRow {
  id: string;
  name: string;
  /** « niv. 20-60 ». */
  levels: string;
  /** « 15 contre 15 ». */
  teams: string;
  /** « tranche 20-29 · attente 1 à 5 min »: the dimmed line under it. */
  sub: string;
}

/** The name over the minimap: the match's while one is on, the zone's otherwise (a dungeon's own is set by the app). */
export const locName = (g: Game): string => g.match ? g.match.def.name : g.zoneDef().name;

const minutes = (ms: number): number => Math.round(ms / 60_000);

/** « 1 à 5 min »: the queue's wait, from the config. */
export const bgWaitText = (): string => {
  const [lo, hi] = CONFIG.bg.queue.waitMs;
  return tr`${minutes(lo)} à ${minutes(hi)} min`;
};

/** « 20-29 »: the bracket the hero plays `def` in (a hero under its first level is shown its first bracket). */
export const bgBracketRange = (g: Game, def?: BattlegroundDef): string => {
  const { lo, hi } = bracketFor(def, Math.max(g.player.level, def?.minLevel ?? 0));
  return lo === hi ? `${lo}` : `${lo}-${hi}`;
};

/** The battlegrounds the game plays (the world's that have rules). */
export function bgRows(g: Game): BgRow[] {
  return (g.content.pvp?.battlegrounds ?? [])
    .filter((b) => RULES[b.id])
    .map((b) => ({
      id: b.id,
      name: b.name,
      levels: tr`niv. ${b.minLevel}-${b.maxLevel}`,
      teams: tr`${b.maxPlayers} contre ${b.maxPlayers}`,
      sub: g.player.level < b.minLevel ? tr`niveau ${b.minLevel} requis` : tr`tranche ${bgBracketRange(g, b)} · attente ${bgWaitText()}`,
    }));
}

/** « Ta tranche : niveaux 20-29 », for the selected battleground `bg` (its own bracket: « niveaux 51-60 » at Alterac Valley), else the hero's. */
export function bgBracketText(g: Game, bg?: string): string {
  const def = bg ? g.content.pvp?.battlegrounds.find((b) => b.id === bg) : undefined;
  // A battleground the hero cannot enter has no bracket of his: it says its level.
  if (def && g.player.level < def.minLevel) return tr`Niveau ${def.minLevel} requis`;
  return tr`Ta tranche : niveaux ${bgBracketRange(g, def)}`;
}

/** The night's strip line (« Soirée JcJ · match 3 · fin 00:00 », « … · en file · … » between two matches), or null with no night on. */
export function bgNightLine(g: Game): string | null {
  const ev = nightEvent(g);
  if (!ev) return null;
  const end = hourText(ev.at + CONFIG.calendar.windowMs, ev.tz);
  const inMatch = g.mode === 'bg' && g.match?.night === ev.id;
  const n = (ev.result?.matches ?? 0) + 1;
  return tr`Soirée JcJ · ${inMatch ? tr`match ${n}` : tr('en file')} · fin ${end}`;
}

/** The guild members who will come along (free, in the hero's bracket, at most the team less the hero), or '' with no guild. */
export function bgGuildText(g: Game): string {
  const night = nightEvent(g);
  if (night) {
    const n = Math.max(0, signCount(g, night) - 1);
    if (n === 0) return tr('Soirée JcJ en cours : aucun inscrit en ligne ne vient avec toi.');
    return tr`Soirée JcJ en cours : ${n} inscrit${pl(n)} en ligne ${n > 1 ? tr('viendront') : tr('viendra')} avec toi.`;
  }
  const guild = g.player.guild;
  if (!guild.founded) return '';
  const n = Math.max(0, ...(g.content.pvp?.battlegrounds ?? []).filter((b) => RULES[b.id]).map((b) => Math.min(guildCandidates(g, b).length, b.maxPlayers - 1)));
  if (n === 0) return tr`Aucun membre de « ${guild.name} » en ligne dans ta tranche.`;
  return tr`${n} membre${pl(n)} de « ${guild.name} » en ligne dans ta tranche ${n > 1 ? tr('viendront') : tr('viendra')} avec toi.`;
}

/** The finder's button for `bg`: its label, and whether it is greyed. */
export function bgButton(g: Game, bg: string): { label: string; disabled: boolean } {
  if (nightOn(g)) return { label: tr('Arrêter la soirée'), disabled: false };
  const block = bgQueueBlock(g, bg);
  const def = g.content.pvp?.battlegrounds.find((b) => b.id === bg);
  if (g.bgQueue?.bg === bg) return { label: tr('Quitter la file'), disabled: false };
  if (block === 'level') return { label: tr`Niveau ${def!.minLevel} requis`, disabled: true };
  if (block === 'deserter') return { label: tr`Déserteur : ${fmtT(g.player.bg.deserterMs)}`, disabled: true };
  if (block) return { label: tr('Rejoindre la file'), disabled: true };
  return { label: tr('Rejoindre la file'), disabled: false };
}

/** The queue popover's block and the pill's text for the battleground queue, or null with none. */
export function bgQueueLines(g: Game): { pill: string; title: string; status: string } | null {
  const q = g.bgQueue;
  if (!q) return null;
  const def = g.content.pvp?.battlegrounds.find((b) => b.id === q.bg);
  const name = def?.name ?? q.bg;
  return {
    pill: name,
    title: tr`${name} · tranche ${bgBracketRange(g, def)}`,
    status: q.phase === 'prop' ? tr('Proposition en cours…') : tr`En file · attente ${bgWaitText()}`,
  };
}

/** The title of the battleground's ready dialog, two lines. */
export const bgProposalTitle = (name: string): string => `${tr`Ton champ de bataille est prêt !`}<br>${name}`;

/** The articles of the nouns the battlegrounds' French names start with. */
const NOUNS: Record<string, string[]> = {
  'la ': ['Ferme', 'Forge', 'Hutte', 'Mine', 'Salle', 'Scierie', 'Tour'],
  'le ': ['Cimetière', 'Départ', 'Fort', 'Fortin', 'Manoir', 'Poste'],
  'les ': ['Écuries'],
  'l’': ['Antre'],
};
/** A place inside a sentence: « la scierie », « le cimetière des Neiges »; a person's name (a keep's, a captain's), and English, as they are. */
const the = (name: string): string => {
  const article = lang() === 'fr' && Object.keys(NOUNS).find((a) => NOUNS[a].includes(/^[^\s-]+/.exec(name)?.[0] ?? ''));
  return article ? `${article}${name[0].toLowerCase()}${name.slice(1)}` : name;
};
/** « à la scierie », « au fort d’Aile-argent », « aux écuries ». */
const to = (name: string): string => (lang() === 'fr' ? `à ${the(name)}`.replace(/^à les? /, (m) => (m === 'à le ' ? 'au ' : 'aux ')) : name);
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);

const sideName = (s: PvpSide): string => (s === 'alliance' ? tr("L'Alliance") : tr('La Horde'));
/** « le drapeau de la Horde »: the flag of `s`'s side. */
const flagOf = (s: PvpSide): string => (s === 'alliance' ? tr("le drapeau de l'Alliance") : tr('le drapeau de la Horde'));

/** « Balinda », « Galvangar », « Drek'Thar »: a captain's or general's name without his title and surname. */
export const npcShort = (name: string): string => name.replace(/^(Captain|Lieutenant|General|Warmaster|Marshal|Capitaine|Général|Maître de guerre|Maréchal)\s+/, '').split(' ')[0]!;

/** The chat line of a battleground event (the system tone), or null when it says nothing (a death, a wave). */
export function bgChat(e: SimEvent, g: Game): string | null {
  const bgName = (id: string): string => g.content.pvp?.battlegrounds.find((b) => b.id === id)?.name ?? id;
  // The events are drained after the tick, when the match may be over: the names come from the content.
  const placeName = (bg: string, id: string): string => {
    const def = g.content.pvp?.battlegrounds.find((b) => b.id === bg);
    return (def ? RULES[bg]?.places(def) ?? [] : []).find((p) => p.id === id)?.name ?? id;
  };
  switch (e.type) {
    case 'bgProposal':
      return e.auto ? tr`Proposition acceptée automatiquement : ${bgName(e.bg)}.` : null;
    case 'bgDeclined':
      return e.expired ? tr`Proposition expirée : tu as quitté la file (${bgName(e.bg)}).` : null;
    case 'bgStart':
      return tr`La bataille pour ${bgName(e.bg)} commence dans ${Math.round(CONFIG.bg.prepMs / 60_000)} minutes.`;
    case 'bgGates':
      return tr`La bataille pour ${bgName(e.bg)} a commencé !`;
    case 'bgAssault': {
      if (e.name) return tr`${sideName(e.side)} attaque ${the(e.name)} !`;
      const min = Math.round(CONFIG.bg.arathi.contestMs / 60_000);
      return tr`${sideName(e.side)} attaque ${the(placeName(e.bg, e.place))} ! Sans réaction, elle en prendra le contrôle dans ${min} minute${pl(min)}.`;
    }
    case 'bgTaken':
      return e.name ? tr`${sideName(e.side)} a pris ${the(e.name)}.` : tr`${sideName(e.side)} a pris ${the(placeName(e.bg, e.place))} !`;
    case 'bgDefended':
      return e.name ? tr`${sideName(e.side)} a défendu ${the(e.name)}.` : tr`${sideName(e.side)} a défendu ${the(placeName(e.bg, e.place))} !`;
    case 'bgTower':
      return the(e.name).startsWith('le ') ? tr`${cap(the(e.name))} est détruit !` : tr`${cap(the(e.name))} est détruite !`;
    case 'bgGeneral': {
      const npc = g.content.pvp?.battlegrounds.find((b) => b.id === e.bg)?.av?.generals[e.side].npc;
      const name = npc ? g.content.creatures[npc]?.name : undefined;
      return name ? tr`${npcShort(name)} est attaqué !` : null;
    }
    case 'bgNpcDead':
      if (e.kind === 'captain') return tr`Le capitaine ${npcShort(e.name)} est mort !`;
      return e.kind === 'general' ? tr`${npcShort(e.name)} est mort !` : null;
    case 'bgFlagTaken':
      return tr`${e.by} a pris ${flagOf(e.flag)} !`;
    case 'bgFlagDropped':
      return tr`${flagOf(e.flag)[0].toUpperCase()}${flagOf(e.flag).slice(1)} a été lâché par ${e.by} !`;
    case 'bgFlagReturned':
      return e.by ? tr`${e.by} a ramené ${flagOf(e.flag)} à sa base !` : tr`${flagOf(e.flag)[0].toUpperCase()}${flagOf(e.flag).slice(1)} est retourné à sa base.`;
    case 'bgCapture':
      return tr`${e.by} a capturé ${flagOf(e.flag)} !`;
    case 'bgNear':
      return tr`${sideName(e.side)} est proche de la victoire !`;
    case 'bgEnd':
      if (e.quit) return tr`Tu as quitté le champ de bataille. Déserteur pendant ${Math.round(CONFIG.bg.deserterMs / 60_000)} min.`;
      if (e.view.winner === 'draw') return tr('Match nul : aucun camp ne l\'emporte.');
      return e.view.winner ? tr`${sideName(e.view.winner)} gagne !` : null;
    default:
      return null;
  }
}

/** The preparation's countdown lines: « … dans 1 minute. » once `prepLeft` crosses 60 s, « … dans 30 secondes. » at 30 s. `said` is the steps already written (2: the start's own line). */
export function bgPrepStep(g: Game, said: number): { said: number; line: string | null } {
  const m = g.match;
  if (!m || g.mode !== 'bg') return { said, line: null };
  const left = matchView(m).prepLeft;
  const name = m.def.name;
  if (left > 0 && left <= 30_000 && said > 0) return { said: 0, line: tr`La bataille pour ${name} commence dans 30 secondes.` };
  if (left > 0 && left <= 60_000 && said > 1) return { said: 1, line: tr`La bataille pour ${name} commence dans 1 minute.` };
  return { said, line: null };
}

/** The deserter's line at a load: a match left by a reload, with the wait still running. */
export const bgReloadLine = (g: Game): string | null =>
  g.player.bg.deserterMs > 0 && !g.match
    ? tr`Tu as quitté le champ de bataille : match perdu. Déserteur pendant ${fmtT(g.player.bg.deserterMs)}.`
    : null;

/** One side's score line: its resources and the bases it holds. */
export interface BgScoreLine {
  side: PvpSide;
  text: string;
}

/** The longest carrier's name shown whole on a score line, in characters. */
const FLAG_NAME = 12;

/** The state of one side's own flag, for its score line. */
function flagText(f: NonNullable<MatchView['flags']>[PvpSide]): string {
  switch (f.state) {
    case 'home':
      return tr('drapeau à la base');
    case 'carried': {
      const n = f.carrier ?? '';
      return tr`drapeau pris par ${n.length > FLAG_NAME ? `${n.slice(0, FLAG_NAME - 1)}…` : n}`;
    }
    case 'dropped':
      return tr`drapeau au sol ${fmtT(f.left)}`;
    case 'back':
      return tr`drapeau de retour dans ${fmtT(f.left)}`;
  }
}

/**
 * The score lines of a match: the Alliance's then the Horde's, during the preparation the gates' countdown (null once open), and
 * `long` (a battleground with a cap, once its match passes `warsong.longMs`: the minutes left to the forced end).
 */
export function bgScoreLines(view: MatchView): { lines: BgScoreLine[]; prep: string | null; long: string | null } {
  const av = view.av;
  if (av) {
    const lines = (['alliance', 'horde'] as const).map((side): BgScoreLine => {
      const s = av.sides[side];
      const total = av.places.reduce((n, p) => n + p.objectives.filter((o) => o.kind === 'tower' && o.holder === side).length, 0);
      return { side, text: tr`Tours ${s.towers}/${total} · Capit. ${s.captain ? tr('en vie') : tr('mort')} · Gén. ${s.general ? (side === 'alliance' ? marshalsText(side, s.marshals) : tr`${s.marshals} maître${pl(s.marshals)}`) : tr('mort')}` };
    });
    const long = view.open && !view.winner && view.time >= CONFIG.bg.av.longMs ? tr("Match long : seule la mort d'un général y met fin") : null;
    return { lines, prep: view.open ? null : tr`Ouverture des portes dans ${fmtT(view.prepLeft)}`, long };
  }
  const flags = view.flags;
  const win = flags ? CONFIG.bg.warsong.win : CONFIG.bg.arathi.win;
  const lines = (['alliance', 'horde'] as const).map((side): BgScoreLine => {
    if (flags) return { side, text: tr`Drapeaux : ${view.score[side]}/${win} · ${flagText(flags[side])}` };
    const held = view.bases.filter((b) => b.holder === side).length;
    return { side, text: tr`Bases : ${held}  Ressources : ${view.score[side]}/${win}` };
  });
  const long = flags && view.open && !view.winner && view.time >= CONFIG.bg.warsong.longMs
    ? tr`Match long : fin forcée dans ${Math.max(1, Math.ceil((CONFIG.bg.warsong.capMs - view.time) / 60_000))} min`
    : null;
  return { lines, prep: view.open ? null : tr`Ouverture des portes dans ${fmtT(view.prepLeft)}`, long };
}

/** « 3 maréchaux » (the Alliance's), « 1 maître de guerre » (the Horde's). */
const marshalsText = (side: PvpSide, n: number): string =>
  side === 'alliance' ? (n > 1 ? tr`${n} maréchaux` : tr`${n} maréchal`) : tr`${n} maître${pl(n)} de guerre`;

const placeNameOf = (view: MatchView, id: string): string => {
  const p = view.places.find((q) => q.id === id);
  return p?.kind === 'mid' ? tr('Le milieu') : (p?.name ?? id);
};

const isMid = (view: MatchView, id: string): boolean => view.places.find((q) => q.id === id)?.kind === 'mid';

/** « à Silverwing Hold », « au milieu »: a place with its preposition. */
const placeAt = (view: MatchView, id: string): string => (isMid(view, id) ? tr('au milieu') : lang() === 'fr' ? to(placeNameOf(view, id)) : `at ${placeNameOf(view, id)}`);

const foeOf = (s: PvpSide): PvpSide => (s === 'alliance' ? 'horde' : 'alliance');

/** The side whose flag the hero carries (the enemy's), or null. */
const heroCarries = (view: MatchView): PvpSide | null => {
  const me = view.players.find((p) => p.me);
  const foe = foeOf(view.hero);
  return me && view.flags?.[foe].state === 'carried' && view.flags[foe].carrier === me.name ? foe : null;
};

/** The tracker's order line: the standing order, or the hero's own choice when there is none. */
export function bgOrderLine(view: MatchView): string {
  const o = view.order;
  const me = view.players.find((p) => p.me);
  if (!o) return tr`Aucun ordre : ${me?.name ?? tr('ton héros')} choisit seul`;
  if (view.flags && (o.place.startsWith('flag:') || o.place === 'mid')) {
    if (o.place === 'mid') return tr('Ordre : tenir le milieu');
    const side = o.place.slice(5) as PvpSide;
    const f = view.flags[side];
    if (heroCarries(view)) return tr('Ordre : ramener le drapeau');
    if (f.state === 'dropped') return tr('Ordre : ramasser le drapeau');
    if (side !== view.hero) {
      if (f.state === 'carried') return tr`Ordre : escorter ${f.carrier} (${side === 'alliance' ? tr("drapeau de l'Alliance") : tr('drapeau de la Horde')})`;
      return tr`Ordre : prendre ${flagOf(side)}`;
    }
    if (f.state === 'carried') return tr`Ordre : poursuivre ${f.carrier}`;
    return tr`Ordre : défendre ${the(placeNameOf(view, `room:${side}`))}`;
  }
  return tr`Ordre : ${o.attack ? tr('attaquer') : tr('défendre')} ${the(placeNameOf(view, o.place))}`;
}

/** The tracker's hero line: where the hero is and what he is doing. */
export function bgHeroLine(view: MatchView): string {
  const me = view.players.find((p) => p.me);
  if (!me) return '';
  if (me.state === 'dead') return tr`Mort : résurrection dans ${fmtT(view.nextWave)}`;
  const carried = heroCarries(view);
  if (carried) return tr`Tu portes ${flagOf(carried)}`;
  if (me.state === 'prep' || !view.open) return tr`Préparation : ouverture dans ${fmtT(view.prepLeft)}`;
  if (me.state === 'walk' && me.to) return tr`En route vers ${isMid(view, me.to) ? tr('le milieu') : the(placeNameOf(view, me.to))}`;
  const here = view.players.filter((p) => p.place === me.place && (p.state === 'idle' || p.state === 'fight'));
  if (me.state === 'fight') {
    const mine = here.filter((p) => p.team === me.team).length;
    return tr`Combat ${placeAt(view, me.place)} : ${mine} contre ${here.length - mine}`;
  }
  const at = placeAt(view, me.place);
  return `${at[0].toUpperCase()}${at.slice(1)}`;
}

/** The tracker's block of a match: the title with the clock, the order and the hero's line. */
export function bgTrackerLines(view: MatchView, name: string): { title: string; order: string; hero: string } {
  return { title: `${name} · ${fmtT(view.time)}`, order: bgOrderLine(view), hero: bgHeroLine(view) };
}

/* ---------- the map window (ui/bg-map.ts) ---------- */

/** The picture's box in the window, in pixels (issue #424: 1.51× the former 384 × 278, the same ratio, so the crops below stay undistorted and their rooms' distances in px grow by as much). */
export const BG_MAP_BOX = { w: 580, h: 420 } as const;
/** The marks' scale on `BG_MAP_BOX` (the Alterac Valley strip keeps 1). */
export const BG_MAP_MARK = 1.5;
/** The part of each battleground's picture the box shows: [left, top, right, bottom] as fractions of the picture (the bases and the two starts sit in it, or just outside: `bgMapPoint` clamps). */
export const BG_MAP_CROP: Record<string, readonly [number, number, number, number]> = {
  'bg:3': [0.22, 0.1, 0.78, 0.71],
  // Warsong Gulch: the two rooms sit far apart on the picture's height (0.113 and 0.929), so the box shows a little more than the
  // picture (the dark ground shows past its edges), undistorted (width ÷ height 0.918), the rooms 34 px from the top and 58 from the bottom on the former 384 × 278 box (1.51× that now).
  'bg:2': [-0.05, -0.036, 1.07, 1.184],
  // Alterac Valley: the strip's 150 × 440 box shows the road's column of the 900 × 600 picture, undistorted (width ÷ height 0.2275 =
  // 150/440 ÷ 1.5), the two starts and the 13 places inside it (the first 33 px from the top, the last 36 from the bottom).
  'bg:1': [0.389, 0.026, 0.591, 0.918],
};
/** The Alterac Valley strip's box in the window, in pixels. */
export const BG_AV_BOX = { w: 150, h: 440 } as const;
/** How far from the Alterac Valley strip's edge a point is kept, in pixels. */
const MAP_EDGE = 8;
/** The same on `BG_MAP_BOX`: half a start emblem, Math.round(18 × 1.5) = 27 px, rounded up, so a clamped start is never cut. */
export const BG_MAP_EDGE = 14;

/** A `map` fraction of the picture as pixels of the box, clamped inside it. */
export function bgMapPoint(crop: readonly [number, number, number, number], map: readonly [number, number], box: { readonly w: number; readonly h: number } = BG_MAP_BOX, edge: number = box === BG_MAP_BOX ? BG_MAP_EDGE : MAP_EDGE): [number, number] {
  const [l, t, r, b] = crop;
  const x = ((map[0] - l) / (r - l)) * box.w;
  const y = ((map[1] - t) / (b - t)) * box.h;
  const clamp = (v: number, max: number): number => Math.round(Math.min(max - edge, Math.max(edge, v)));
  return [clamp(x, box.w), clamp(y, box.h)];
}

/** A base on the map window. */
export interface BgMapBase {
  id: string;
  /** `base`: Arathi's; `flag`: a flag room (its emblem is its side's, not clickable: the order goes on its flag); `mid`: the middle (the grey ring). */
  kind: 'base' | 'flag' | 'mid';
  name: string;
  x: number;
  y: number;
  /** The emblem shown: the assaulter's while assaulted, else the holder's, null while neutral and quiet. */
  emblem: PvpSide | null;
  holder: PvpSide | null;
  assault: PvpSide | null;
  /** Living players of the hero's side there, then the enemy's. */
  mine: number;
  theirs: number;
  /** The assault's countdown: the share of its time left (0..1) and its text, or null. */
  bar: { share: number; text: string; side: PvpSide } | null;
  /** The ✝ line (hero's side's dead waiting for this graveyard), or null. */
  grave: string | null;
  ordered: boolean;
}

/** A flag on the map window. */
export interface BgMapFlag {
  /** Whose flag it is. */
  side: PvpSide;
  state: 'home' | 'carried' | 'dropped' | 'back';
  x: number;
  y: number;
  /** The carrier's name, or the clock of a dropped or returning flag; '' at home. */
  text: string;
  /** The share of the drop's time left (0..1) while dropped, else null. */
  bar: number | null;
  ordered: boolean;
}

/** A side's start on the map window. */
export interface BgMapStart {
  id: string;
  side: PvpSide;
  x: number;
  y: number;
  grave: string | null;
}

/** A living player's dot. */
export interface BgMapDot {
  name: string;
  team: PvpSide;
  cls: string;
  me: boolean;
  guild: boolean;
  x: number;
  y: number;
}

/** Radius, in pixels, of the circle players at one spot are spread on. */
const SPREAD = 9;

/** The living players' dots on a box: those at one spot sit on a small circle, each at the angle its slot gives (the golden angle: neighbours never stack). */
function mapDots(view: MatchView, crop: readonly [number, number, number, number], box: { readonly w: number; readonly h: number }): BgMapDot[] {
  const alive = view.players.filter((p) => p.state !== 'dead');
  const key = (pos: readonly [number, number]): string => `${pos[0].toFixed(4)},${pos[1].toFixed(4)}`;
  const groups = new Map<string, number>();
  for (const p of alive) groups.set(key(p.pos), (groups.get(key(p.pos)) ?? 0) + 1);
  return alive.map((p): BgMapDot => {
    const [x, y] = bgMapPoint(crop, p.pos, box);
    const a = p.slot * 2.399963;
    const r = groups.get(key(p.pos))! > 1 ? (box === BG_MAP_BOX ? Math.round(SPREAD * BG_MAP_MARK) : SPREAD) : 0;
    return { name: p.name, team: p.team, cls: p.cls, me: p.me, guild: p.guild, x: Math.round(x + Math.cos(a) * r), y: Math.round(y + Math.sin(a) * r) };
  });
}

/** Everything the map window draws, from the match's view. */
export function bgMapModel(view: MatchView): {
  bases: BgMapBase[];
  starts: BgMapStart[];
  dots: BgMapDot[];
  flags: BgMapFlag[];
  /** The standing order's mark: the base and the line's two ends (the hero's dot, or his start's spot when he has none), or null. */
  order: { place: string; attack: boolean; from: [number, number]; to: [number, number] } | null;
  orderLine: string;
  heroLine: string;
  /** « Tu portes le drapeau : retour à Silverwing Hold » while the hero carries, else null (the order's line then goes under it). */
  carryLine: string | null;
} {
  const crop = BG_MAP_CROP[view.bg];
  if (!crop) throw new Error(`No map crop for the battleground "${view.bg}"`);
  const foes: PvpSide = view.hero === 'alliance' ? 'horde' : 'alliance';
  const here = (id: string, team: PvpSide): number =>
    view.players.filter((p) => p.team === team && p.place === id && (p.state === 'idle' || p.state === 'fight')).length;
  const grave = (id: string): string | null => {
    const n = view.players.filter((p) => p.state === 'dead' && p.team === view.hero && p.rise === id).length;
    return n > 0 ? `✝ ${n} · ${fmtT(view.nextWave)}` : null;
  };
  const contest = CONFIG.bg.arathi.contestMs;
  const bases: BgMapBase[] = [];
  const starts: BgMapStart[] = [];
  for (const p of view.places) {
    const [x, y] = bgMapPoint(crop, p.map);
    if (p.kind === 'start') {
      starts.push({ id: p.id, side: p.id.endsWith('horde') ? 'horde' : 'alliance', x, y, grave: grave(p.id) });
      continue;
    }
    const b = view.bases.find((q) => q.place === p.id);
    const holder = b?.holder ?? null;
    const assault = b?.assault ?? null;
    const kind = p.kind === 'flag' || p.kind === 'mid' ? p.kind : 'base';
    const roomSide: PvpSide | null = kind === 'flag' ? (p.id.endsWith('horde') ? 'horde' : 'alliance') : null;
    bases.push({
      id: p.id, kind, name: kind === 'mid' ? tr('Le milieu') : p.name, x, y,
      holder: roomSide ?? holder, assault,
      emblem: roomSide ?? assault ?? holder,
      mine: here(p.id, view.hero), theirs: here(p.id, foes),
      bar: assault && b ? { share: Math.max(0, Math.min(1, b.left / contest)), text: fmtT(b.left), side: assault } : null,
      grave: grave(p.id),
      ordered: view.order?.place === p.id,
    });
  }
  const dots = mapDots(view, crop, BG_MAP_BOX);
  const dropMs = CONFIG.bg.warsong.dropMs;
  const flags: BgMapFlag[] = [];
  for (const side of ['alliance', 'horde'] as const) {
    const f = view.flags?.[side];
    if (!f) continue;
    const [x, y] = bgMapPoint(crop, f.pos);
    flags.push({
      side, state: f.state, x, y,
      text: f.state === 'carried' ? (f.carrier ?? '') : f.state === 'dropped' || f.state === 'back' ? fmtT(f.left) : '',
      bar: f.state === 'dropped' ? Math.max(0, Math.min(1, f.left / dropMs)) : null,
      ordered: view.order?.place === `flag:${side}`,
    });
  }
  let order: { place: string; attack: boolean; from: [number, number]; to: [number, number] } | null = null;
  const aimFlag = view.order?.place.startsWith('flag:') ? flags.find((f) => `flag:${f.side}` === view.order!.place) : undefined;
  const target = aimFlag ?? (view.order ? bases.find((b) => b.id === view.order!.place) : undefined);
  if (view.order && target) {
    const meDot = dots.find((d) => d.me);
    const start = starts.find((s) => s.side === view.hero);
    const from: [number, number] | null = meDot ? [meDot.x, meDot.y] : start ? [start.x, start.y] : null;
    if (from) order = { place: view.order.place, attack: view.order.attack, from, to: [target.x, target.y] };
  }
  const carried = heroCarries(view);
  const carryLine = carried ? tr`Tu portes le drapeau : retour ${to(placeNameOf(view, `room:${view.hero}`))}` : null;
  return { bases, starts, dots, flags, order, orderLine: bgOrderLine(view), heroLine: bgHeroLine(view), carryLine };
}

/* ---------- Alterac Valley's window: the strip and the list (ui/bg-map.ts) ---------- */

/** A line under a place's row: one fact, and its burn bar when it has one. */
export interface BgAvSub {
  text: string;
  /** Dimmed: a note, not a state. */
  dim: boolean;
  /** The burn's share left (0..1) and the side that burns it, or null. */
  bar: { share: number; side: PvpSide } | null;
}

/** A row of the list: one place of the road. */
export interface BgAvRow {
  id: string;
  name: string;
  /** `[A]`, `[H]`, `[H>A]` (the Horde assaults the Alliance's), `[A>-]` (assaults a neutral one), `[✕]` destroyed; '' for a place that holds no objective. */
  mark: string;
  /** « 3 – 6 »: the hero's side's players there, then the enemy's. */
  count: string;
  subs: BgAvSub[];
  /** « ✝ 3 · 0:12 », or null. */
  grave: string | null;
  ordered: boolean;
}

/** An objective's picture on the strip, by the id of the client's map icon. */
export interface BgAvIcon {
  id: string;
  place: string;
  icon: string;
  x: number;
  y: number;
  ordered: boolean;
}

const sideLetter = (s: PvpSide): string => (s === 'alliance' ? 'A' : 'H');

/** The mark of an objective: its holder's, with the assaulter's before a `>`. */
function avMark(o: { holder: PvpSide | null; assault: PvpSide | null; destroyed: boolean }): string {
  if (o.destroyed) return '[✕]';
  if (o.assault) return `[${sideLetter(o.assault)}>${o.holder ? sideLetter(o.holder) : '-'}]`;
  return o.holder ? `[${sideLetter(o.holder)}]` : '[-]';
}

/** The client's map icon (`bgPoi:<kind>:<state>`) of an objective. */
function avIcon(o: { kind: 'tower' | 'graveyard'; holder: PvpSide | null; assault: PvpSide | null; destroyed: boolean }): string {
  const state = o.destroyed ? 'destroyed' : o.assault ? `assault-${o.assault}` : (o.holder ?? 'neutral');
  return `bgPoi:${o.kind}:${state}`;
}

/** Everything Alterac Valley's tall window draws, from the match's view: the list's rows in road order, and the strip's icons, starts, dots and order. */
export function bgAvModel(view: MatchView): {
  rows: BgAvRow[];
  icons: BgAvIcon[];
  starts: BgMapStart[];
  dots: BgMapDot[];
  order: { place: string; attack: boolean; from: [number, number]; to: [number, number] } | null;
  orderLine: string;
  heroLine: string;
} {
  const av = view.av;
  const crop = BG_MAP_CROP[view.bg];
  if (!av || !crop) throw new Error(`No Alterac Valley view for the battleground "${view.bg}"`);
  const foe = foeOf(view.hero);
  const burn = CONFIG.bg.av.burnMs;
  const grave = (id: string): string | null => {
    const n = view.players.filter((p) => p.state === 'dead' && p.team === view.hero && p.rise === id).length;
    return n > 0 ? `✝ ${n} · ${fmtT(view.nextWave)}` : null;
  };
  const point = (id: string): [number, number] => bgMapPoint(crop, view.places.find((q) => q.id === id)!.map, BG_AV_BOX);
  const rows: BgAvRow[] = [];
  const icons: BgAvIcon[] = [];
  for (const pl of av.places) {
    const name = view.places.find((q) => q.id === pl.place)?.name ?? pl.place;
    const subs: BgAvSub[] = [];
    const many = pl.objectives.length > 1;
    pl.objectives.forEach((o, i) => {
      if (many) subs.push({ text: tr`${o.name} : ${avMark(o)}`, dim: false, bar: null });
      if (o.guards.total > 0 && !o.destroyed) {
        subs.push({ text: tr`Gardes : ${o.guards.alive}/${o.guards.total}`, dim: false, bar: null });
        if (o.guards.alive > 0 && o.holder && pl.here[foeOf(o.holder)] > 0) subs.push({ text: tr('imprenable tant que les gardes vivent'), dim: true, bar: null });
      }
      if (o.assault && !o.destroyed) subs.push({ text: fmtT(o.left), dim: false, bar: { share: Math.max(0, Math.min(1, o.left / burn)), side: o.assault } });
      const [x, y] = point(pl.place);
      icons.push({ id: o.id, place: pl.place, icon: avIcon(o), x: Math.round(x + (i - (pl.objectives.length - 1) / 2) * 16), y, ordered: view.order?.place === pl.place });
    });
    for (const n of pl.npcs) {
      if (n.kind === 'captain') subs.push({ text: tr`${npcShort(n.name)} : ${n.alive ? tr`en vie${n.hp < 100 ? ` · ${n.hp}${percent()}` : ''}` : tr('mort')}`, dim: false, bar: null });
      else subs.push({ text: n.alive ? tr`Général · ${marshalsText(n.side, av.sides[n.side].marshals)}` : tr`Général : mort`, dim: false, bar: null });
    }
    const mine = pl.seated?.[view.hero];
    if (mine && pl.here[view.hero] > 0) subs.push({ text: tr`Ton camp : ${mine.n} / ${mine.max}`, dim: false, bar: null });
    const g = grave(pl.place);
    if (g) subs.push({ text: g, dim: false, bar: null });
    const main = pl.objectives[0];
    rows.push({
      id: pl.place,
      name,
      mark: main ? avMark(main) : '',
      count: `${pl.here[view.hero]} – ${pl.here[foe]}`,
      subs, grave: g,
      ordered: view.order?.place === pl.place,
    });
  }
  const starts: BgMapStart[] = view.places.filter((p) => p.kind === 'start').map((p) => {
    const [x, y] = point(p.id);
    return { id: p.id, side: p.id.endsWith('horde') ? 'horde' : 'alliance', x, y, grave: grave(p.id) };
  });
  const dots = mapDots(view, crop, BG_AV_BOX);
  let order: { place: string; attack: boolean; from: [number, number]; to: [number, number] } | null = null;
  if (view.order) {
    const meDot = dots.find((d) => d.me);
    const start = starts.find((s) => s.side === view.hero);
    const from: [number, number] | null = meDot ? [meDot.x, meDot.y] : start ? [start.x, start.y] : null;
    if (from) order = { place: view.order.place, attack: view.order.attack, from, to: point(view.order.place) };
  }
  return { rows, icons, starts, dots, order, orderLine: bgOrderLine(view), heroLine: bgHeroLine(view) };
}

/* ---------- the score board (ui/bg-score.ts) ---------- */

export type BgScoreTab = 'all' | PvpSide;

/** A player's row of the score board. */
export interface BgScoreRow {
  /** The name cut with « … » past `BG_SCORE_NAME`, and the full one for the `title`. */
  name: string;
  full: string;
  team: PvpSide;
  me: boolean;
  kills: number;
  deaths: number;
  /** The counters of the rules (`bgScoreHeads` names them). */
  feats: number[];
}

/** The longest name shown whole, in characters. */
export const BG_SCORE_NAME = 16;

/** Every player of the tab, by killing blows, then fewer deaths, then name. */
export function bgScoreRows(view: MatchView, tab: BgScoreTab): BgScoreRow[] {
  return view.players
    .filter((p) => tab === 'all' || p.team === tab)
    .map((p): BgScoreRow => {
      const full = `${p.name} (${p.team === 'alliance' ? 'A' : 'H'})`;
      const cut = p.name.length > BG_SCORE_NAME ? `${p.name.slice(0, BG_SCORE_NAME - 1)}…` : p.name;
      return {
        name: `${cut} (${p.team === 'alliance' ? 'A' : 'H'})`,
        full, team: p.team, me: p.me, kills: p.kills, deaths: p.deaths, feats: [...p.feats],
      };
    })
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.full.localeCompare(b.full));
}

const FEAT_HEADS: Record<string, string> = { assaults: tr('Attaquées'), defends: tr('Défendues'), captures: tr('Drapeaux capturés'), returns: tr('Drapeaux ramenés'),
  gyAssaults: tr('Cimetières attaqués'), gyDefends: tr('Cimetières défendus'), towerAssaults: tr('Tours attaquées'), towerDefends: tr('Tours défendues') };

/** The French heads of the counter columns, by the rules' ids (`MatchView.feats`). */
export function bgScoreHeads(view: Pick<MatchView, 'feats'>): string[] {
  const head = (id: string): string => {
    const h = FEAT_HEADS[id];
    if (!h) throw new Error(`bgScoreHeads: no head for the counter « ${id} »`);
    return h;
  };
  return view.feats.map(head);
}

/** The board's texts: the title, the band under it and the hero's honor line. */
export function bgScoreTexts(view: MatchView, name: string, final: boolean): { title: string; head: string; foot: string } {
  return {
    title: final && view.winner ? (view.winner === 'draw' ? tr('Match nul') : tr`${sideName(view.winner)} gagne !`) : name,
    head: tr`Alliance ${view.score.alliance} · Horde ${view.score.horde} · durée ${fmtT(view.time)}`,
    foot: tr`Honneur gagné : ${view.honorPts} · Victoires honorables : ${view.honorKills}`,
  };
}
