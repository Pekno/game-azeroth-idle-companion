import { pl, tr } from '../i18n/index.ts';
import { zoneById } from '../content/index.ts';
import type { Game } from '../sim/game.ts';
import { zoneLevel } from '../sim/levels.ts';
import { CONFIG } from '../sim/config.ts';
import type { ZoneTask } from '../sim/zone.ts';
import { conLevel, esc, imWhole, objOf } from './kit.ts';
import { chainOf, planLines } from './quest-lines.ts';
import { byWhere, whereOf, whereText } from './quest-where.ts';

/*
 * The tracker's quests (the box under the minimap, `renderTracker` in ui/hud.ts): the hero's log (sim/zone/log.ts) as the client's tracker shows
 * the quests it watches, at most five, a block each: its title (the kind's icon, its level in its colour), then one line per objective with its
 * count; the one the objective step works on top, marked by a gold bar and a gold title; a quest met says « Objectif atteint : à rendre »; a
 * quest whose next step stands in another zone (ui/quest-where.ts, issue #339 step 4: where it is worked next, not the zone whose list holds it)
 * is a title and that zone's name (« Objectifs : Westfall », « À rendre : Orgrimmar »), waiting for the hero to go there; a step the dump gives
 * no place for says « lieu inconnu ». The quests worked where the hero stands come first, the other zones after by name; what doesn't fit (the five, or the room the box has above the outing bar: ui/hud.ts takes quests off until it fits) is told as « + n autres quêtes ».
 */

/** The client's tracker watches at most this many quests. */
export const TRACKED_MAX = 5;
/** The quests the tracker shows, in order, and how many of the log are left out. */
export function trackedQuests(g: Game, cap = TRACKED_MAX): { shown: ZoneTask[]; more: number } {
  const z = g.zone;
  const order = byWhere(g, z.log, z.task);
  const shown = order.slice(0, cap);
  return { shown, more: order.length - shown.length };
}

/** One quest's block. */
/** `compact`: a quest not worked is its title alone (green when met), for a box short of room. */
function questHTML(g: Game, t: ZoneTask, worked: boolean, compact: boolean): string {
  const p = g.player;
  const w = whereOf(g, t);
  const zone = zoneById(g.content, t.zone);
  const level = t.plan.level ?? t.plan.def.level ?? (zone ? zoneLevel(p.level, zone) : p.level);
  const away = !w.here;
  const title = `<div class="ti">${imWhole(objOf(t.plan).ic, 12)} [${conLevel(p.level, level)}] ${esc(t.plan.name)}${t.plan.def.group ? tr(' (Groupe)') : ''}</div>`;
  const mark = worked ? ' cur' : '';
  if (compact && !worked) return `<div class="tkq${mark}">${away ? title : title.replace('class="ti"', `class="ti"${t.done ? ' style="color:#4cc75a"' : ''}`)}</div>`;
  if (away) return `<div class="tkq${mark}" data-tq="away">${title}<div class="ob" style="color:#9aa4b0">${esc(whereText(w))}</div></div>`;
  if (t.done) return `<div class="tkq${mark} met">${title}<div class="ob" style="color:#4cc75a">${tr`Objectif atteint : à rendre`}</div></div>`;
  const lines = planLines(g, t.plan, t);
  const chain = worked ? chainOf(g, t.plan.def) : null;
  return (
    `<div class="tkq${mark}">${title}` +
    lines.map((l) => `<div class="ob" style="color:${l.met ? '#4cc75a' : '#ffd36b'}">${esc(l.text)}${l.met ? '&nbsp;✓' : ''}</div>`).join('') +
    (w.unknown ? `<div class="ob" style="color:#9aa4b0">${tr`Lieu inconnu : jouée ici`}</div>` : '') +
    (chain ? `<div class="ob" style="color:#9aa4b0">${tr`Chaîne : étape ${chain.step}/${chain.of}`}</div>` : '') +
    (t.tries ? `<div class="ob" style="color:#ff9a7a">${tr`Échecs : ${t.tries}/${CONFIG.zone.quest.maxTries}`}</div>` : '') +
    '</div>'
  );
}

/** The tracker's quests: a block each, then « + n autres quêtes » when the log holds more; '' for an empty log. */
export function questsHTML(g: Game, cap = TRACKED_MAX, compact = false): string {
  const { shown, more } = trackedQuests(g, cap);
  if (!shown.length) return '';
  return (
    shown.map((t) => questHTML(g, t, t === g.zone.task, compact)).join('') +
    (more ? `<div class="ob tqmore" style="padding-left:0;color:#c8ccd8">${tr`+ ${more} autre${pl(more)} quête${pl(more)} · Journal (L)`}</div>` : '')
  );
}
