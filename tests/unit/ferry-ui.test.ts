import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { routeBetween, routeMs, type Pt } from '../../src/sim/zone/path.ts';
import { boardingPoint } from '../../src/sim/zone/transport.ts';
import { renderTracker } from '../../src/ui/hud.ts';
import { legendHTML } from '../../src/ui/map-marks.ts';
import type { App } from '../../src/ui/types.ts';

/* #623: what the tracker and the map legend say while the hero waits for Feathermoon's boat. */

// Node has no canvas for the icons: the words are what is checked.
vi.mock('../../src/assets/index.ts', async (orig) => ({ ...(await orig<typeof import('../../src/assets/index.ts')>()), im: () => '<img>', uiIcon: () => 'ui.png', uiIconSide: () => 12, uiIconHeight: () => 12, art: () => ({ url: 'art.png', width: 16, height: 16 }), itemIcon: () => 'item.png', classIcon: () => 'class.png' }));
vi.mock('../../src/ui/town.ts', async (orig) => ({ ...(await orig<typeof import('../../src/ui/town.ts')>()), supplyImg: () => '' }));
vi.mock('../../src/ui/dock-icon.ts', () => ({ dockIcon: () => '<img>' }));

const FERRY = CONTENT.transports!.find((t) => t.id === 'transport:177233')!;
const Z = 'zone:357';
const ISLE_FM: Pt = [-4371, 3340];
const SHORE: Pt = [-4344, 2428];
const WAIT = 'En attente du bateau pour Forgotton Coast';

/** An Alliance hero standing at Feathermoon's pier, the boat away. */
function atThePier() {
  const g = game(2, { zone: Z, level: 45 } as never);
  // The boat stays 60 s at Feathermoon from the start of its cycle: this hero reaches the pier too late for it.
  g.time = FERRY.periodMs + 70_000;
  const route = routeBetween(g, ISLE_FM, SHORE, Z)!;
  const p = boardingPoint(g, FERRY, 0)!;
  g.zone.phase = 'wait';
  g.zone.leg = { kind: 'giver', from: ISLE_FM, to: SHORE, yd: route.yd, step: g.zone.outing, route };
  g.zone.t = routeMs(routeBetween(g, ISLE_FM, p.at, Z, false, true, [undefined, p.layer])!, 1) + 1;
  return { g, app: { game: g, ui: {}, tips: { seen: new Set<string>() } } as unknown as App };
}

const count = (s: string, part: string): number => s.split(part).length - 1;

describe('at the dock (#623)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('writes the boat sentence once in the map legend, on a line that wraps', () => {
    const html = legendHTML(atThePier().app);
    expect(count(html, WAIT)).toBe(1);
    expect(html).toMatch(new RegExp(`class="mzl2 mzwrap"(?:(?!class="mzl2).)*${WAIT}`));
  });

  it('keeps the tracker\'s walk line', () => {
    const box = { style: {} as Record<string, string>, innerHTML: '', offsetTop: 0, offsetHeight: 0 };
    vi.stubGlobal('document', { getElementById: (id: string) => (id === 'tracker' ? box : null) });
    renderTracker(atThePier().app);
    expect(box.innerHTML).toContain('tkwalk');
    expect(box.innerHTML).toContain(WAIT);
  });
});
