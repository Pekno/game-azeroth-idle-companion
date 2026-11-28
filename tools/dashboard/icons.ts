/*
 * The game's own pictures in the dashboard: the client's class icons, race faces, medallions, zone maps and UI icons,
 * served by src/assets (the same client.json the game fetches at boot), and the badge that puts an icon and a name on
 * anything a metric is about (`EntityRef`). A thing without a picture shows its text, with one console warning.
 */
import clientUrl from '../../src/assets/client.json?url';
import { loadAtlas } from '../../src/assets/native.ts';
import { art, assets, classIcon, factionIcon, hasArt, raceFace, initAssets, itemIcon, loadFonts, uiIcon } from '../../src/assets/index.ts';
import type { EntityRef } from '../balance/report.ts';
import type { ContentIndex } from './api-types.ts';
import { api, h } from './ui.ts';

const atlasUrls = import.meta.glob('../../src/assets/ui-atlas.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/* ---------- boot ---------- */

let ready = false;
let index: ContentIndex | null = null;
let booting: Promise<void> | null = null;

/** Loads the client's pictures and fonts once (and the content index, for names and zones); never rejects. */
export function bootIcons(): Promise<void> {
  booting ??= (async () => {
    try {
      const client: unknown = await fetch(clientUrl).then((r) => r.json());
      initAssets(client);
      await loadAtlas(assets().atlas, atlasUrls['../../src/assets/ui-atlas.png']);
      await loadFonts();
      ready = true;
    } catch (e) {
      console.warn("The client's pictures are not available; the dashboard shows names only.", e);
    }
    await getIndex();
  })();
  return booting;
}

/** The sandbox's content index (names, zones, factions), fetched once; null when the CLI cannot give it. */
export async function getIndex(): Promise<ContentIndex | null> {
  if (index) return index;
  try {
    const r = await api<ContentIndex | { error: string }>('/content-index');
    if (!('error' in r)) index = r;
  } catch {
    // Names fall back to the ids.
  }
  return index;
}

export const picturesReady = (): boolean => ready;

const warned = new Set<string>();
function warnOnce(what: string, e: unknown): void {
  if (warned.has(what)) return;
  warned.add(what);
  console.warn(`No picture for ${what}`, e);
}

/** A picture's URL from the game's assets, or null (with one warning) when the game has none. */
function pic(what: string, get: () => string): string | null {
  if (!ready) return null;
  try {
    return get();
  } catch (e) {
    warnOnce(what, e);
    return null;
  }
}

/* ---------- colors ---------- */

export const CLASS_COLORS: Record<string, string> = {
  Guerrier: '#C79C6E',
  Paladin: '#F58CBA',
  Chasseur: '#ABD473',
  Voleur: '#FFF569',
  Prêtre: '#FFFFFF',
  Chaman: '#0070DE',
  Mage: '#69CCF0',
  Démoniste: '#9482C9',
  Druide: '#FF7D0A',
};
export const QUALITY_COLORS: Record<string, string> = { gray: '#9d9d9d', white: '#ffffff', green: '#1eff00', blue: '#0070dd', purple: '#a335ee', none: '#6b7390' };
const RANK_ORDER = ['hated', 'hostile', 'unfriendly', 'neutral', 'friendly', 'honored', 'revered', 'exalted'];
const RANK_ALIASES: Record<string, string> = { hai: 'hated', inamical: 'unfriendly', neutre: 'neutral', amical: 'friendly', honore: 'honored', revere: 'revered', exalte: 'exalted' };
const RANK_COLORS = ['#cc2222', '#ff4400', '#ff8800', '#c9c9c9', '#1eff00', '#3fd9a8', '#5ab4ff', '#ffd36b'];
const ROLE_COLORS: Record<string, string> = { tank: '#5ab4ff', heal: '#6bd68a', dps: '#e66767' };
export const FACTION_BY_RACE: Record<string, 'alliance' | 'horde'> = {
  humain: 'alliance',
  nain: 'alliance',
  gnome: 'alliance',
  'elfe-de-la-nuit': 'alliance',
  orc: 'horde',
  'mort-vivant': 'horde',
  tauren: 'horde',
  troll: 'horde',
};

export const classColor = (cls: string): string => CLASS_COLORS[cls] ?? '#d8dce8';
export const qualityColor = (q: string): string => QUALITY_COLORS[q] ?? '#d8dce8';

/** A series color for an entity when it has a fixed one (a class, a quality, a role), else undefined. */
export function entityColor(ref: Pick<EntityRef, 'kind' | 'id'>): string | undefined {
  if (ref.kind === 'class') return CLASS_COLORS[ref.id];
  if (ref.kind === 'quality') return QUALITY_COLORS[ref.id];
  if (ref.kind === 'role') return ROLE_COLORS[ref.id];
  return undefined;
}

const rankIndex = (id: string): number => {
  const k = id.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return RANK_ORDER.indexOf(RANK_ALIASES[k] ?? k);
};

function hueOf(id: string): number {
  let x = 0;
  for (const c of id) x = (x * 31 + c.charCodeAt(0)) % 360;
  return x;
}

/* ---------- names ---------- */

const numericId = (id: string): string => id.slice(id.indexOf(':') + 1);

export function entityName(ref: EntityRef): string {
  if (ref.label) return ref.label;
  switch (ref.kind) {
    case 'race':
      return index?.races.find((r) => r.id === ref.id)?.name ?? ref.id;
    case 'zone':
      return index?.zones.find((z) => z.id === ref.id)?.name ?? ref.id;
    case 'dungeon':
      return index?.dungeons.find((z) => z.id === ref.id)?.name ?? ref.id;
    case 'raid':
      return index?.raids?.find((z) => z.id === ref.id)?.name ?? ref.id;
    case 'faction':
      return ref.id === 'alliance' ? 'Alliance' : ref.id === 'horde' ? 'Horde' : ref.id;
    case 'policy':
      return ref.id === 'fair' ? 'Fair rolls' : ref.id === 'aggressive' ? 'Aggressive rolls' : ref.id;
    case 'level':
      return `Level ${ref.id}`;
    case 'steps':
      return `${ref.id} steps`;
    case 'week':
      return `Week ${ref.id}`;
    case 'hour':
      return `${ref.id} h`;
    case 'food':
      return `Food ${ref.id}`;
    case 'drink':
      return `Drink ${ref.id}`;
    case 'quality':
      return ref.id === 'none' ? 'No gear' : ref.id;
    default:
      return ref.id;
  }
}

/* ---------- elements ---------- */

function img(url: string, size: number, cls = ''): HTMLImageElement {
  return h('img', { class: `px ${cls}`, src: url, width: size, height: size, alt: '' });
}

function gem(color: string, size: number, hollow = false): HTMLElement {
  return h('span', { class: `gem${hollow ? ' hollow' : ''}`, style: `--c:${color};width:${Math.round(size * 0.6)}px;height:${Math.round(size * 0.6)}px` });
}

/** The thumbnail of a zone's map (`zone:12`), or null. */
function zoneThumb(zoneId: string, size: number): HTMLElement | null {
  const n = numericId(zoneId);
  const url = pic(`zone map ${zoneId}`, () => {
    if (!hasArt(`zoneMap:${n}`)) throw new Error(`no art zoneMap:${n}`);
    return art(`zoneMap:${n}`).url;
  });
  return url ? h('img', { class: 'thumb', src: url, width: Math.round(size * 2), height: size, alt: '' }) : null;
}

/** The entrance zone of a dungeon or raid, when the index says. */
export function zoneOfInstance(ref: EntityRef): string | undefined {
  const list = ref.kind === 'raid' ? index?.raids : index?.dungeons;
  const z = list?.find((d) => d.id === ref.id)?.zone;
  return z == null ? undefined : z.startsWith('zone:') ? z : `zone:${z}`;
}

/** The icon of an entity (without its name), or null when it has none. `size` is the icon's side in pixels. */
export function entityIcon(ref: EntityRef, size = 16): HTMLElement | null {
  switch (ref.kind) {
    case 'class': {
      const u = pic(`class ${ref.id}`, () => classIcon(ref.id));
      return u ? img(u, size) : null;
    }
    case 'race': {
      const u = pic(`race ${ref.id}`, () => raceFace(ref.id, 'm'));
      return u ? img(u, size, 'round') : null;
    }
    case 'faction': {
      const u = pic(`faction ${ref.id}`, () => factionIcon(ref.id));
      return u ? img(u, size) : null;
    }
    case 'role': {
      const u = pic(`role ${ref.id}`, () => uiIcon(ref.id));
      return u ? img(u, size) : null;
    }
    case 'policy': {
      const u = pic(`policy ${ref.id}`, () => uiIcon(ref.id === 'fair' ? 'greed' : 'need'));
      return u ? img(u, size) : null;
    }
    case 'food':
    case 'drink': {
      const u = pic(ref.kind, () => uiIcon(ref.kind));
      return u ? img(u, size) : null;
    }
    case 'item': {
      const id = Number(numericId(ref.id));
      const u = pic(`item ${ref.id}`, () => itemIcon({ id, kind: 'item', name: ref.label ?? ref.id } as unknown as Parameters<typeof itemIcon>[0]));
      return u ? img(u, size) : null;
    }
    case 'zone':
      return zoneThumb(ref.id, size);
    case 'dungeon':
    case 'raid': {
      const z = zoneOfInstance(ref);
      return (z && zoneThumb(z, size)) || h('span', { class: 'chip-dot', style: `background:hsl(${hueOf(ref.id)} 45% 38%);width:${size}px;height:${size}px` });
    }
    case 'quality':
      return gem(qualityColor(ref.id), size, ref.id === 'none');
    default:
      return null;
  }
}

/** The label of an entity, in its color when it has one. */
function entityLabel(ref: EntityRef): HTMLElement {
  const c = entityColor(ref);
  return h('span', { class: 'b-label', style: c ? `color:${c}` : undefined }, entityName(ref));
}

/**
 * Something a number is about, as an inline element: its icon and its name (a class in its color, a quality as a
 * gem, a zone as its map, a rank as a colored pill…). `size` is the icon's side in pixels.
 */
export function entityBadge(ref: EntityRef, size = 16): HTMLElement {
  const tip = ref.id === entityName(ref) ? `${ref.kind}` : `${ref.kind}: ${ref.id}`;
  switch (ref.kind) {
    case 'rank': {
      const i = rankIndex(ref.id);
      const c = RANK_COLORS[i] ?? '#9aa2b8';
      return h('span', { class: 'pill rank', title: tip, style: `--c:${c}` }, entityName(ref));
    }
    case 'level':
    case 'steps':
    case 'week':
    case 'hour':
    case 'other':
      return h('span', { class: `pill ${ref.kind}`, title: tip }, entityName(ref));
    default: {
      const icon = entityIcon(ref, size);
      return h('span', { class: `badge badge-${ref.kind}${icon ? '' : ' no-icon'}`, title: tip }, icon, entityLabel(ref));
    }
  }
}

/** The sorting key of a rank (for ordering), -1 for an unknown one. */
export const rankOrder = rankIndex;

/* ---------- money ---------- */

/** Copper as the game's coins: `12[gold] 34[silver] 56[copper]`, leaving out the empty higher parts. */
export function money(copper: number, size = 12): HTMLElement {
  const root = h('span', { class: 'money' });
  if (!Number.isFinite(copper)) {
    root.append('—');
    return root;
  }
  const neg = copper < 0;
  const c = Math.round(Math.abs(copper));
  const g = Math.floor(c / 10000);
  const s = Math.floor(c / 100) % 100;
  const k = c % 100;
  const parts: [number, string][] = [];
  if (g) parts.push([g, 'gold']);
  if (s && g < 1000) parts.push([s, 'silver']);
  if ((k && !g) || !parts.length) parts.push([k, 'copper']);
  if (neg) root.append('−');
  parts.forEach(([n, id], i) => {
    const u = pic(`coin ${id}`, () => uiIcon(id));
    if (i) root.append(' ');
    root.append(h('span', { class: `coin ${id}` }, String(n)));
    if (u) root.append(img(u, size, 'coin-icon'));
    else root.append(id[0]);
  });
  return root;
}
