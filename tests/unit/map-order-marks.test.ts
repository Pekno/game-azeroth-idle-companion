import { describe, expect, it } from 'vitest';
import { game } from './helpers/content.ts';
import { questEntry } from '../../src/sim/quests.ts';
import { giveOrder } from '../../src/sim/zone/order.ts';
import { zoneMapMarks, type MapMark } from '../../src/render/zone-marks.ts';
import { orderAction } from '../../src/ui/map-order.ts';
import { zoneDocks, zoneFlights } from '../../src/ui/map-marks.ts';
import type { App } from '../../src/ui/types.ts';

/* Issue #500, step 6: the marks of the hero's zone take a click, and each tooltip says what the click orders. */

function setup(seed = 11) {
  const g = game(seed);
  g.advance(2000);
  const app = { game: g, ui: { mapSel: null } } as unknown as App;
  return { g, app, zd: g.zoneDef() };
}
const first = (g: ReturnType<typeof game>, kind: MapMark['kind']): MapMark => {
  const m = zoneMapMarks(g, 0).find((x) => x.kind === kind);
  if (!m) throw new Error(`no ${kind} mark`);
  return m;
};

describe('the zone map’s marks and what a click orders (issue #500)', () => {
  it('a « ! » takes the quests, with its words', () => {
    const { g, app, zd } = setup();
    const m = first(g, 'giver');
    expect(m.quests?.length).toBeGreaterThan(0);
    const a = orderAction(app, zd, m);
    expect(a.ask).toMatchObject({ kind: 'giver', zone: zd.id });
    expect(a.lines).toEqual(['Clic : y aller et prendre']);
  });

  it('an inn’s or a capital’s icon walks to its town', () => {
    const { g, app, zd } = setup();
    const m = first(g, 'inn');
    expect(m.town).toBeTruthy();
    const a = orderAction(app, zd, m);
    expect(a.ask).toMatchObject({ kind: 'town', town: m.town });
    expect(a.lines).toEqual(['Clic : y aller']);
  });

  it('a gray master walks to his town, and says he will be learned', () => {
    const { g, app, zd } = setup();
    g.player.taxi = [];
    const f = zoneFlights(app, zd).find((x) => !x.known);
    expect(f).toBeTruthy();
    const a = orderAction(app, zd, f!);
    expect(a.ask?.kind).toBe('town');
    expect(a.lines).toEqual(['Clic : y aller (il sera appris)']);
  });

  it('an objective and a fight on the route order their job', () => {
    const { g, app, zd } = setup();
    const obj: MapMark = { kind: 'objective', ic: 'objPack', at: [0, 0], title: 'Objectif', lines: [], quests: [123456] };
    expect(orderAction(app, zd, obj).ask).toMatchObject({ kind: 'objective', quest: 123456 });
    const met: MapMark = { kind: 'met', ic: 'objPack', at: [1, 1], title: 'Combat', lines: [], mob: zd.mobs[0].id, point: 0 };
    const a = orderAction(app, zd, met);
    expect(a.ask).toMatchObject({ kind: 'camp', mob: zd.mobs[0].id });
    expect(a.lines).toEqual(['Clic : chasser ici']);
    expect(g.mode).toBe('zone');
  });

  it('a dock, a vendor and a graveyard order nothing', () => {
    const { app, zd } = setup();
    for (const kind of ['dock', 'vendor', 'graveyard'] as const) expect(orderAction(app, zd, { kind, ic: null, at: [0, 0], title: 'x', lines: [] })).toEqual({ ask: null, lines: [] });
    for (const d of zoneDocks(app, zd)) expect(orderAction(app, zd, d).ask).toBeNull();
  });

  it('a quest already taken says « Déjà pris. »', () => {
    const { g, app, zd } = setup();
    const m = first(g, 'giver');
    const q = zd.quests.find((x) => questEntry(x) === m.quests![0])!;
    g.zone.log.push({ plan: { name: q.name, quest: m.quests![0], def: q, goals: [], names: [], reward: {} as never, level: undefined }, zone: zd.id, got: [], tries: 0, turns: 0, ready: false } as never);
    expect(orderAction(app, zd, m).lines).toEqual(['Déjà pris.']);
  });

  it('the pending order’s own mark says it cancels', () => {
    const { g, app, zd } = setup();
    const m = first(g, 'giver');
    const { ask } = orderAction(app, zd, m);
    expect(giveOrder(g, ask)).toBe(true);
    expect(orderAction(app, zd, m).lines).toEqual(['Clic : annuler l’ordre']);
  });
});

describe('another zone’s map shows its quests (issue #500, step 7)', () => {
  /** A zone other than the hero's whose map shows a « ! », and its mark. */
  function elsewhere() {
    const { g, app } = setup();
    for (const z of g.content.zones) {
      if (z.id === g.player.zone || !z.extent) continue;
      const m = zoneMapMarks(g, 0, z.id).find((x) => x.kind === 'giver' && x.ic);
      if (m) return { g, app, zd: z, m };
    }
    throw new Error('no other zone shows a « ! »');
  }

  it('shows its « ! » marks and keeps the hero’s own zone’s apart', () => {
    const { g, zd, m } = elsewhere();
    expect(m.quests?.length).toBeGreaterThan(0);
    expect(zoneMapMarks(g, 0, zd.id).every((x) => ['giver', 'ender', 'objective', 'incomplete'].includes(x.kind))).toBe(true);
    expect(zoneMapMarks(g, 0).some((x) => x.kind === 'inn')).toBe(true);
  });

  it('the click’s ask carries that zone’s id, with the trip in the tooltip', () => {
    const { app, zd, m } = elsewhere();
    const a = orderAction(app, zd, m);
    expect(a.ask).toMatchObject({ kind: 'giver', zone: zd.id });
    expect(a.lines.at(-1)).toBe('Clic : y aller, puis prendre');
  });

  it('a dock of another zone orders nothing', () => {
    const { app, zd } = elsewhere();
    const dock: MapMark = { kind: 'dock', ic: null, at: [0, 0], title: 'Quai', lines: [] };
    expect(orderAction(app, zd, dock).ask).toBeNull();
  });

  it('giving it sets the trip and keeps the order', () => {
    const { g, app, zd, m } = elsewhere();
    const a = orderAction(app, zd, m);
    expect(a.lines.join()).not.toContain('Aucun chemin');
    giveOrder(g, a.ask);
    expect(g.player.mapOrder).toMatchObject({ kind: 'giver', zone: zd.id });
    expect(g.zone.travel?.to).toBe(zd.id);
  });
});

describe('the map strip’s order line (issue #500, step 8)', () => {
  it('holds the label and « Annuler » while an order is pending, and neither without', async () => {
    const { orderStripHTML } = await import('../../src/ui/worldmap.ts');
    const { g, app, zd } = setup();
    expect(orderStripHTML(app)).toBe('');
    const m = first(g, 'giver');
    const ask = orderAction(app, zd, m).ask!;
    giveOrder(g, ask);
    expect(g.player.mapOrder).toBeTruthy();
    const html = orderStripHTML(app);
    expect(html).toContain('Ordre : Prendre les quêtes');
    expect(html).toContain('data-maporder-cancel');
    expect(html).toContain('Annuler');
  });
});

describe('the outing bar and the away summary (issue #500, step 9)', () => {
  it('routeCaption names the pending order as the next stop, and nothing without', async () => {
    const { routeCaption } = await import('../../src/ui/outing-route.ts');
    const { g, app, zd } = setup();
    expect(routeCaption(g)).toBeNull();
    giveOrder(g, orderAction(app, zd, first(g, 'giver')).ask!);
    expect(routeCaption(g)).toMatch(/^Prochain : Prendre les quêtes/);
  });

  it('the summary says how the order ended, or that it is pending', async () => {
    const { orderLine } = await import('../../src/ui/offline.ts');
    const at = (given: string | null, ended: string | null) => orderLine({ order: { given, ended } } as never);
    expect(at(null, null)).toBeNull();
    expect(at('Prendre les quêtes', 'done')).toBe('Ordre terminé : Prendre les quêtes');
    expect(at('X', 'cancel')).toBe('Ordre annulé : X');
    expect(at('X', 'deaths')).toContain('Ordre abandonné : 3 morts');
    expect(at('X', 'stuck')).toContain('rien ne progresse');
    expect(at('X', 'failed')).toContain('quête abandonnée');
    expect(at('X', null)).toBe('Ordre en cours : X');
  });
});
