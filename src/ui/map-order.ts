import { tr } from '../i18n/index.ts';
import type { ZoneDef } from '../content/types.ts';
import type { MapMark } from '../render/zone-marks.ts';
import { CONFIG } from '../sim/config.ts';
import { orderBlock, sameOrder, type MapOrderAsk } from '../sim/zone/order.ts';
import { zoneTowns, type Town } from '../sim/towns.ts';
import { sideOf } from '../sim/zone/walk.ts';
import { tripLine } from './map-travel.ts';
import type { App } from './types.ts';

/*
 * The orders of the zone map (issue #500), the UI's half: what a click on a mark asks of the sim (`MapOrderAsk`, sent as the `mapOrder` command) and what its tooltip says it does.
 * Pure on the app, like `map-travel.ts`, so the icon, the tooltip and the tests say the same thing. The refusals are the sim's own (`orderBlock`): the tooltip shows the reason a click would be refused for.
 */

/** A mark of the layer as `orderAction` reads it: a flight master carries the town he stands in (his order is a walk to it). */
export type OrderMark = MapMark & { known?: boolean; id?: string };

/** The town a flight master stands in (his own camp, or the inn that joined him): the nearest usable one within the join distance. */
function masterTown(app: App, zd: ZoneDef, m: OrderMark): Town | null {
  const g = app.game;
  let best: Town | null = null;
  let bd: number = CONFIG.towns.joinYd;
  for (const t of zoneTowns(g.content, zd.id)) {
    if (t.side && t.side !== sideOf(g)) continue;
    const d = Math.hypot(t.at[0] - m.at[0], t.at[1] - m.at[1]);
    if (d <= bd) {
      bd = d;
      best = t;
    }
  }
  return best;
}

/** The ask a mark of the hero's zone makes, or null when it orders nothing (a dock, a graveyard, a vendor, a grey « ? »). */
function askOf(app: App, zd: ZoneDef, m: OrderMark): MapOrderAsk | null {
  const g = app.game;
  const at: [number, number] = [m.at[0], m.at[1]];
  switch (m.kind) {
    case 'giver': return { kind: 'giver', zone: zd.id, at };
    case 'ender': return { kind: 'ender', zone: zd.id, at };
    case 'objective': {
      const open = (m.quests ?? []).find((q) => g.zone.log.some((t) => t.plan.quest === q && !t.done)) ?? m.quests?.[0];
      return open === undefined ? null : { kind: 'objective', zone: zd.id, at, quest: open };
    }
    case 'met': return m.mob ? { kind: 'camp', zone: zd.id, at, mob: m.mob, ...(m.point !== undefined ? { point: m.point } : {}) } : null;
    case 'inn': case 'emissary': return m.town ? { kind: 'town', zone: zd.id, at, town: m.town } : null;
    case 'flight': {
      const t = m.town ? { id: m.town } : masterTown(app, zd, m);
      return t ? { kind: 'town', zone: zd.id, at, town: t.id } : null;
    }
    default: return null;
  }
}

/** What a click does, in the tooltip's words. */
const DOES: Partial<Record<OrderMark['kind'], string>> = {
  giver: tr('Clic : y aller et prendre'),
  ender: tr('Clic : y aller et rendre'),
  objective: tr('Clic : remplir cet objectif'),
  met: tr('Clic : chasser ici'),
  inn: tr('Clic : y aller'),
  emissary: tr('Clic : y aller, sa page s’ouvre tant que tu y es'),
};

/**
 * What a click on a mark of the hero's zone orders: the ask to send (null: the mark orders nothing), and the tooltip's lines under the mark's own. A refusal's reason is the line (a click writes the same
 * reason in the chat); the pending order's own mark says it cancels.
 */
export function orderAction(app: App, zd: ZoneDef, mark: OrderMark): { ask: MapOrderAsk | null; lines: string[] } {
  const g = app.game;
  if (g.mode !== 'zone') return { ask: null, lines: [] };
  // Another zone's map: its quest marks order the trip, then the job (a learned master is the taxi, a dock is read-only).
  if (zd.id !== g.player.zone) {
    if (mark.kind !== 'giver' && mark.kind !== 'ender' && mark.kind !== 'objective') return { ask: null, lines: [] };
    const far = askOf(app, zd, mark);
    if (!far) return { ask: null, lines: [] };
    const held = g.player.mapOrder;
    if (held && sameOrder(held, far)) return { ask: far, lines: [tr('Clic : annuler l’ordre')] };
    const no = orderBlock(g, far);
    if (no) return { ask: far, lines: [no] };
    const then = mark.kind === 'giver' ? tr('prendre') : mark.kind === 'ender' ? tr('rendre') : tr('remplir');
    return { ask: far, lines: [tripLine(g, zd), tr`Clic : y aller, puis ${then}`] };
  }
  const ask = askOf(app, zd, mark);
  if (!ask) return { ask: null, lines: [] };
  const pending = g.player.mapOrder;
  if (pending && sameOrder(pending, ask)) return { ask, lines: [tr('Clic : annuler l’ordre')] };
  const why = orderBlock(g, ask);
  if (why) return { ask, lines: [why] };
  if (mark.kind === 'flight') return { ask, lines: [mark.known ? tr('Clic : y aller') : tr('Clic : y aller (il sera appris)')] };
  return { ask, lines: [DOES[mark.kind] ?? tr('Clic : y aller')] };
}
