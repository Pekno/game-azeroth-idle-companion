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
