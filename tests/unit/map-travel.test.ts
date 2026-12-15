import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { zoneFlights } from '../../src/ui/map-marks.ts';
import { flightAction, panelAction, roadText, tripLine } from '../../src/ui/map-travel.ts';
import { glue, stageTime, tripSummary, wayText } from '../../src/ui/route-text.ts';
import { money } from '../../src/sim/text.ts';
import type { ZoneDef } from '../../src/content/types.ts';
import type { App } from '../../src/ui/types.ts';

/* Issue #413: a click on a learned flight master's icon is the travel; the panel's action row says what is left. */

const UNKNOWN_TIP = 'Maître de vol pas encore découvert : le groupe l’apprend en arrivant dans sa zone ou en passant près de lui.';

function setup() {
  const g = game(3);
  const app = { game: g, ui: { mapSel: null } } as unknown as App;
  const own = g.zoneDef();
  const other = CONTENT.zones.find((z) => z.id !== own.id && zoneFlights(app, z).length > 0)!;
  const nodes = zoneFlights(app, other);
  return { g, app, own, other, nodes };
}

describe('flightAction', () => {
  it('(a) says « Tu es ici. » on the hero’s own zone, inert', () => {
    const { app, own } = setup();
    expect(flightAction(app, own, true)).toEqual({ go: null, lines: ['Tu es ici.'] });
  });

  it('(b) says « Tu en pars… » while the trip has set off', () => {
    const { g, app, own, other } = setup();
    g.zone.travel = { to: other.id } as never;
    g.zone.phase = 'travel';
    expect(flightAction(app, own, true)).toEqual({ go: null, lines: ['Tu en pars…'] });
  });

  it('(c) cancels a trip not yet set off, known or not, and the dispatch clears it', () => {
    const { g, app, own, other } = setup();
    g.zone.travel = { to: other.id } as never;
    g.zone.phase = 'zone' as never;
    for (const known of [true, false]) expect(flightAction(app, own, known)).toEqual({ go: own.id, lines: ['Annuler le départ'] });
    g.dispatch({ type: 'travel', zoneId: own.id } as never);
    expect(g.zone.travel).toBeFalsy();
  });

  it('(d) says the road’s state on the trip’s destination', () => {
    const { g, app, other } = setup();
    g.zone.travel = { to: other.id } as never;
    expect(flightAction(app, other, true)).toEqual({ go: null, lines: [roadText(app)] });
  });

  it('(e) asks to finish the dungeon first', () => {
    const { g, app, other } = setup();
    (g as { mode: string }).mode = 'dungeon';
    expect(flightAction(app, other, true)).toEqual({ go: null, lines: ['Termine d’abord ton donjon.'] });
  });

  it('(f) leaves an unlearned master inert, with the learning rule', () => {
    const { app, other } = setup();
    expect(flightAction(app, other, false)).toEqual({ go: null, lines: [UNKNOWN_TIP, 'Non découvert.'] });
  });

  it('(g) sends a learned master’s zone, with the trip text of the sim and « faute d’or » when broke', () => {
    const { g, app, other } = setup();
    g.player.gold = 1e6;
    const t = tripSummary(g, other);
    expect(t).toBeTruthy();
    const a = flightAction(app, other, true);
    expect(a.go).toBe(other.id);
    expect(a.lines[0]).toBe(other.name);
    expect(a.lines[1]).toBe(`Trajet : ${stageTime(t!.ms)} · ${wayText(t!)}${t!.fare > 0 ? ` · ${glue(money(t!.fare))}` : ''}${t!.broke ? ' · faute d’or' : ''}`);
    expect(a.lines[2]).toBe('Clic : y aller');
    // a routed case with a fare, then the same broke
    g.player.taxi = CONTENT.zones.flatMap((z) => zoneFlights(app, z).map((n) => n.id));
    g.player.gold = 1e6;
    const priced = CONTENT.zones.find((z) => z.id !== g.player.zone && (tripSummary(g, z)?.fare ?? 0) > 0);
    expect(priced).toBeDefined();
    g.player.gold = 1e6;
    expect(tripLine(g, priced!)).not.toContain('faute d’or');
    expect(tripLine(g, priced!)).toContain(glue(money(tripSummary(g, priced!)!.fare)));
    g.player.gold = 0;
    expect(tripLine(g, priced!)).toContain(' · faute d’or');
    expect(flightAction(app, priced!, true).lines[1]).toBe(tripLine(g, priced!));
  });

  it('(g) still sends a learned master whose zone has no known route', () => {
    const { g, app } = setup();
    // a zone with no extent has no Town to fly to: the planner finds no way
    const z = { ...CONTENT.zones.find((x) => x.id !== g.player.zone)!, extent: undefined } as unknown as ZoneDef;
    expect(tripSummary(g, z)).toBeNull();
    const a = flightAction(app, z, true);
    expect(a.go).toBe(z.id);
    expect(a.lines[1]).toBe('Trajet : aucun chemin connu');
  });

  it('gives a go for a learned master of another zone and none for an unlearned one (what marksHTML writes as data-travel)', () => {
    const { g, app, other, nodes } = setup();
    g.player.taxi = [nodes[0].id];
    const marks = zoneFlights(app, other);
    for (const m of marks) expect(flightAction(app, other, m.known).go !== null).toBe(m.known);
    expect(marks.some((m) => m.known)).toBe(true);
  });
});

describe('panelAction', () => {
  it('shows the hint, or « Y aller » when no master is learned', () => {
    const { g, app, other, nodes } = setup();
    g.player.taxi = [];
    expect(panelAction(app, other)).toEqual({ kind: 'button', text: 'Y aller', go: other.id });
    g.player.taxi = [nodes[0].id];
    expect(panelAction(app, other)).toEqual({ kind: 'hint', text: 'Clique un maître de vol sur la carte pour y aller.' });
  });

  it('says where the hero is, and the pending cancel', () => {
    const { g, app, own, other } = setup();
    expect(panelAction(app, own)).toEqual({ kind: 'text', text: 'Tu es ici.' });
    g.zone.travel = { to: other.id } as never;
    g.zone.phase = 'zone' as never;
    const p = panelAction(app, own);
    if (zoneFlights(app, own).length) expect(p).toEqual({ kind: 'hint', text: 'Clique un maître de vol d’ici pour annuler.' });
    else expect(p).toEqual({ kind: 'button', text: 'Rester ici', go: own.id });
    expect(panelAction(app, other)).toEqual({ kind: 'text', text: roadText(app) });
  });
});
