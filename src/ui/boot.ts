import { tr } from '../i18n/index.ts';
import { watchSheets } from '../assets/sheets.ts';

/*
 * The loading screen (#boot in index.html, over the screen in its frame): from the first paint until the game, the
 * creation screen or the catch-up's own bar takes over. Before client.json is in there is none of the client's pictures
 * or fonts, so it is drawn in CSS alone (main.css `.boot`). One bar across the boot's stages, each a span of it: the
 * world's and the pictures' downloads (to the byte when the server says their sizes), the world's checks, the sheets
 * (counted as they load, assets/sheets.ts watchSheets) and the first scene's. A boot that fails says so on it. While the login
 * screen plays (ui/login.ts) it takes the bar's place: it watches the same progress (watchBoot).
 */

let shown = true;
/** A failed boot's bar stays as it says, whatever load is still under way. */
let failed = false;

/** What the login's progress frame shows of the bar (watchBoot): the fraction and the stage's line. */
let sink: ((f: number, text: string) => void) | null = null;
let at = 0;
let line = tr('Chargement…');

const el = (id: string): HTMLElement | null => document.getElementById(id);

/** The bar at `f` (0-1) and, when given, the stage's line. */
function set(f: number, text?: string): void {
  if (failed) return;
  const pct = Math.round(Math.max(0, Math.min(1, f)) * 100);
  el('bootfill')?.style.setProperty('width', `${pct}%`);
  el('boot')?.setAttribute('aria-valuenow', String(pct));
  const s = el('bootline');
  if (text !== undefined && s) s.textContent = text;
  at = Math.max(0, Math.min(1, f));
  if (text !== undefined) line = text;
  sink?.(at, line);
}

/** Calls `fn` with the bar's fraction and line now and at every change, until it is called with null (the login's progress frame). */
export function watchBoot(fn: ((f: number, text: string) => void) | null): void {
  sink = fn;
  fn?.(at, line);
}

/** Lets the page paint the bar before a long synchronous step. */
export const painted = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

/** Watches the boot for an error while the screen is up, to say so instead of a bar that stops. */
export function initBoot(): void {
  const fail = (e: unknown) => {
    if (!shown || failed) return;
    el('boot')?.classList.add('failed');
    set(1, tr`Le chargement a échoué : ${e instanceof Error ? e.message : String(e)}. Recharge la page.`);
    failed = true;
  };
  addEventListener('error', (ev) => fail(ev.error ?? ev.message));
  addEventListener('unhandledrejection', (ev) => fail(ev.reason));
}

/** A boot that failed while the login screen covered the loading screen: the loading screen comes back to say so. */
export function bootFailed(e: unknown): void {
  if (failed) return;
  shown = true;
  const b = el('boot');
  if (b) b.hidden = false;
  b?.classList.add('failed');
  set(1, tr`Le chargement a échoué : ${e instanceof Error ? e.message : String(e)}. Recharge la page.`);
  failed = true;
}

/**
 * Fetches these JSON files beside the page, the bar going from `from` to `to` as their bytes come in: to the byte when
 * every response gives its size uncompressed, file by file otherwise.
 */
export const bootJson = (urls: readonly string[], from: number, to: number, text: string): Promise<unknown[]> => Promise.all(bootJsonEach(urls, from, to, text));

/** The same, one promise per file: the first one in can be used while the others still come (the bar follows them all). */
export function bootJsonEach(urls: readonly string[], from: number, to: number, text: string): Promise<unknown>[] {
  set(from, text);
  const sizes: (number | null)[] = urls.map(() => null);
  const got = urls.map(() => 0);
  let done = 0;
  const update = () => {
    const known = sizes.every((s) => s !== null && s > 0);
    const f = known ? got.reduce((a, b) => a + b, 0) / (sizes as number[]).reduce((a, b) => a + b, 0) : done / urls.length;
    set(from + (to - from) * f);
  };
  return urls.map(async (url, i) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    // A compressed response's length is not the bytes the stream gives.
    sizes[i] = r.headers.get('content-encoding') ? 0 : Number(r.headers.get('content-length')) || 0;
    let value: unknown;
    if (r.body) {
      const chunks: Uint8Array[] = [];
      const reader = r.body.getReader();
      for (;;) {
        const c = await reader.read();
        if (c.done) break;
        chunks.push(c.value);
        got[i] += c.value.length;
        update();
      }
      value = JSON.parse(await new Blob(chunks as BlobPart[]).text());
    } else value = await r.json();
    done++;
    update();
    return value;
  });
}

/** The bar at `f` with a stage's line, without showing the screen (the login may cover it: its progress frame reads the bar). */
export function bootStage(f: number, text: string): void {
  set(f, text);
}

/** Shows the screen again (after the creation screen), at `f`. */
export function showBoot(f: number, text: string): void {
  shown = true;
  const b = el('boot');
  if (b) b.hidden = false;
  set(f, text);
}

/** Runs `load`, the bar going from `from` to `to` as the sheets it asks for come in. */
export async function bootSheets<T>(load: () => Promise<T>, from: number, to: number, text: string): Promise<T> {
  set(from, text);
  watchSheets((loaded, asked) => set(from + ((to - from) * loaded) / Math.max(1, asked)));
  try {
    return await load();
  } finally {
    watchSheets(null);
    set(to);
  }
}

/** Puts the screen away: the game, the creation screen or the catch-up's bar is up. */
export function hideBoot(): void {
  if (!shown) return;
  shown = false;
  const b = el('boot');
  if (b) b.hidden = true;
}
