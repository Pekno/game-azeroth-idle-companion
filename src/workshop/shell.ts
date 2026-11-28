import type { Content } from '../content/types.ts';
import type { Gender } from '../sim/types.ts';
import { DEFAULT_GROUND, GROUNDS } from './labels.ts';

/*
 * The workshop's shell: the tab bar, the hash router, the one animation-frame loop (only the visible tab's `frame`
 * runs), the picks the tabs share (zoom, ground, hero) and the dev hook `window.__ws`.
 *
 * Hash format: `#<tab>/<part>/<part>?<query>`, each part URI-encoded (a hero key holds accents and dots:
 * `troll.Mage.m`, `humain.Prêtre.f`). No hash means `#characters`.
 */

export interface Ws {
  content: Content;
  /** Global picks, shared by the tabs. */
  state: { zoom: number; ground: string; gender: Gender; race: string; cls: string };
  /** Navigates: sets location.hash, which shows the tab and hands it the rest. */
  go(hash: string): void;
  /** Changes the hash without navigating (no `show`): for a pick the tab already applied. */
  replace(hash: string): void;
  /** Sets a global pick and tells the visible tab (`changed`). */
  set(patch: Partial<Ws['state']>): void;
  /** True when the dev bake API answered. */
  bakeOn(): boolean;
  /** A sheet was reloaded by the bake: tells the visible tab (`changed('sheet')`). */
  sheetChanged(): void;
  /** The visible tab's id. */
  tabId(): string;
}

export interface Panel {
  /** Builds the DOM once, into `root`. */
  mount(root: HTMLElement, ws: Ws): void;
  /** Shown, or its part of the hash changed: `path` is what follows in the hash, `query` its ?params. */
  show(path: string[], query: URLSearchParams): void;
  hide?(): void;
  /** Every animation frame while visible. */
  frame?(now: number): void;
  /** A global pick changed, or a sheet was reloaded by the bake, while visible. */
  changed?(what: 'zoom' | 'ground' | 'hero' | 'sheet'): void;
}

export interface Tab extends Panel {
  id: string;
  title: string;
}

/** The spell effects player's dev hook (`__ws.fx()`), set by spellfx.ts while a player is built. */
export interface FxDev {
  play: (label: string) => void;
  seek: (ms: number | null) => void;
}
export const dev: { fx: FxDev | null } = { fx: null };

export const ZOOMS = [1, 2, 3, 4, 6] as const;
export const DEFAULT_TAB = 'characters';

/** A hash (without the `#`) from a tab and its parts, each URI-encoded, and an optional query. */
export function hashOf(tab: string, parts: readonly string[] = [], query?: Record<string, string>): string {
  const q = query ? new URLSearchParams(query).toString() : '';
  return [tab, ...parts.map(encodeURIComponent)].join('/') + (q ? `?${q}` : '');
}

/** The tab, its parts (decoded, NFC) and its query out of a location hash. */
export function parseHash(hash: string): { tab: string; path: string[]; query: URLSearchParams } {
  const raw = hash.replace(/^#/, '');
  const at = raw.indexOf('?');
  const head = at < 0 ? raw : raw.slice(0, at);
  const query = new URLSearchParams(at < 0 ? '' : raw.slice(at + 1));
  const parts = head.split('/').filter((p) => p !== '').map((p) => {
    try {
      return decodeURIComponent(p).normalize('NFC');
    } catch {
      return p;
    }
  });
  return { tab: parts[0] ?? DEFAULT_TAB, path: parts.slice(1), query };
}

export interface ShellOpts {
  bakeOn: boolean;
  /** The first hero shown (a race id and a class id). */
  race: string;
  cls: string;
}

/** Starts the page: mounts the tabs lazily, follows the hash, runs the frame loop. */
export function startShell(content: Content, tabs: Tab[], opts: ShellOpts): Ws {
  const tabBar = document.getElementById('tabs')!;
  const panels = document.getElementById('panels')!;
  const zoomSel = document.getElementById('zoom') as HTMLSelectElement;
  const groundSel = document.getElementById('ground') as HTMLSelectElement;

  // ×3 where the window has room for a race's six classes side by side, else ×2.
  const state: Ws['state'] = { zoom: window.innerWidth >= 1500 ? 3 : 2, ground: DEFAULT_GROUND, gender: 'm', race: opts.race, cls: opts.cls };
  const roots = new Map<string, HTMLElement>();
  const mounted = new Set<string>();
  let current: Tab | null = null;

  const ws: Ws = {
    content,
    state,
    go(hash) {
      const h = hash.replace(/^#/, '');
      if (location.hash.replace(/^#/, '') === h) route();
      else location.hash = h;
    },
    replace(hash) {
      history.replaceState(null, '', `#${hash.replace(/^#/, '')}`);
    },
    set(patch) {
      const before = { ...state };
      Object.assign(state, patch);
      zoomSel.value = String(state.zoom);
      groundSel.value = state.ground;
      if (state.zoom !== before.zoom) current?.changed?.('zoom');
      if (state.ground !== before.ground) current?.changed?.('ground');
      if (state.gender !== before.gender || state.race !== before.race || state.cls !== before.cls) current?.changed?.('hero');
    },
    bakeOn: () => opts.bakeOn,
    sheetChanged: () => current?.changed?.('sheet'),
    tabId: () => current?.id ?? '',
  };

  // The toolbar's global picks.
  zoomSel.innerHTML = ZOOMS.map((z) => `<option value="${z}">×${z}</option>`).join('');
  groundSel.innerHTML = Object.keys(GROUNDS).map((g) => `<option value="${g}">${g}</option>`).join('');
  zoomSel.value = String(state.zoom);
  groundSel.value = state.ground;
  zoomSel.onchange = () => ws.set({ zoom: Number(zoomSel.value) });
  groundSel.onchange = () => ws.set({ ground: groundSel.value });

  // The tab bar and one container per tab.
  tabBar.replaceChildren(
    ...tabs.map((t) => {
      const a = document.createElement('a');
      a.href = `#${t.id}`;
      a.dataset.tab = t.id;
      a.textContent = t.title;
      return a;
    }),
  );
  for (const t of tabs) {
    let root = document.getElementById(`tab-${t.id}`);
    if (!root) {
      root = document.createElement('section');
      root.id = `tab-${t.id}`;
      panels.appendChild(root);
    }
    root.hidden = true;
    root.className = 'tab';
    roots.set(t.id, root);
  }

  function route(): void {
    const { tab: id, path, query } = parseHash(location.hash);
    const tab = tabs.find((t) => t.id === id) ?? tabs.find((t) => t.id === DEFAULT_TAB)!;
    if (tab !== current) {
      if (current) {
        current.hide?.();
        roots.get(current.id)!.hidden = true;
      }
      current = tab;
      const root = roots.get(tab.id)!;
      root.hidden = false;
      if (!mounted.has(tab.id)) {
        mounted.add(tab.id);
        tab.mount(root, ws);
      }
      for (const a of tabBar.querySelectorAll('a')) a.classList.toggle('on', a.dataset.tab === tab.id);
    }
    tab.show(path, query);
  }

  window.addEventListener('hashchange', route);
  route();

  const loop = (now: number): void => {
    current?.frame?.(now);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  (window as unknown as { __ws: unknown }).__ws = { ws, go: ws.go, tab: () => current?.id ?? '', fx: () => dev.fx };
  return ws;
}
